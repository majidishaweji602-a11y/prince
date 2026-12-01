// ZUKO — Buttons adapter for official WhiskeySockets Baileys
import fs from 'node:fs'
import {
  zukoGenMsg,
  zukoPrepMedia,
  zukoProto
} from './zuko.baileys.js'
import { zukoCfg } from '../config/zuko.config.js'
import { zukoLog } from '../lib/zuko.utils.js'

const thumbCache = new Map()
const urlCache = new Map()

function readThumb(src) {
  if (!src) return null

  if (/^data:image\//i.test(src)) {
    try {
      return Buffer.from(src.split(',')[1], 'base64')
    } catch {
      return null
    }
  }

  if (/^https?:\/\//i.test(src)) return src

  if (!thumbCache.has(src)) {
    try {
      thumbCache.set(src, fs.readFileSync(src))
    } catch {
      thumbCache.set(src, null)
    }
  }

  return thumbCache.get(src)
}

async function fetchThumbBuffer(url) {
  if (urlCache.has(url)) return urlCache.get(url)

  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(10000)
    })

    if (!res.ok) throw new Error(`HTTP ${res.status}`)

    const buffer = Buffer.from(await res.arrayBuffer())
    urlCache.set(url, buffer)
    return buffer
  } catch (error) {
    zukoLog.warn(`Image download failed: ${error.message}`)
    urlCache.set(url, null)
    return null
  }
}

async function resolveImage(src) {
  if (!src) return null

  const resolved = readThumb(src)

  if (typeof resolved === 'string') {
    return fetchThumbBuffer(resolved)
  }

  return resolved
}

function makeInteractiveMessage({
  text,
  footer,
  buttons,
  header
}) {
  return zukoProto.Message.InteractiveMessage.create({
    body: { text: String(text || '') },
    footer: { text: String(footer || '') },
    header: header || {
      title: '',
      hasMediaAttachment: false
    },
    nativeFlowMessage: {
      buttons: buttons.map((button) => {
        if (button.sections) {
          return {
            name: 'single_select',
            buttonParamsJson: JSON.stringify({
              title: button.text || 'Choose',
              sections: button.sections
            })
          }
        }

        if (button.copy) {
          return {
            name: 'cta_copy',
            buttonParamsJson: JSON.stringify({
              display_text: button.text || 'Copy',
              id: `copy_${Date.now()}`,
              copy_code: String(button.copy)
            })
          }
        }

        if (button.url) {
          return {
            name: 'cta_url',
            buttonParamsJson: JSON.stringify({
              display_text: button.text || 'Open link',
              url: button.url,
              merchant_url: button.url
            })
          }
        }

        return {
          name: 'quick_reply',
          buttonParamsJson: JSON.stringify({
            display_text: button.text || 'Select',
            id: button.id || 'selected'
          })
        }
      })
    }
  })
}

async function sendNativeFlow(zuko, {
  text,
  footer,
  buttons,
  image
}) {
  const sock = zuko.sock

  let header = {
    title: '',
    hasMediaAttachment: false
  }

  if (image) {
    const buffer = await resolveImage(image)

    if (buffer) {
      try {
        const media = await zukoPrepMedia(
          { image: buffer },
          {
            upload: sock.waUploadToServer,
            logger: sock.logger
          }
        )

        header = {
          title: '',
          hasMediaAttachment: true,
          imageMessage: media.imageMessage
        }
      } catch (error) {
        zukoLog.warn(`Button image preparation failed: ${error.message}`)
      }
    }
  }

  const interactiveMessage = makeInteractiveMessage({
    text,
    footer,
    buttons,
    header
  })

  const content = {
    viewOnceMessage: {
      message: {
        messageContextInfo: {
          deviceListMetadata: {},
          deviceListMetadataVersion: 2
        },
        interactiveMessage
      }
    }
  }

  const message = zukoGenMsg(
    zuko.jid,
    content,
    {
      quoted: zuko.msg,
      userJid: sock.user?.id
    }
  )

  await sock.relayMessage(
    zuko.jid,
    message.message,
    {
      messageId: message.key.id
    }
  )

  return true
}

function fallbackText(text, footer, buttons) {
  const prefix = zukoCfg.prefixes[0]

  const lines = buttons.map((button) => {
    if (button.copy) {
      return `• ${button.text}: ${button.copy}`
    }

    if (button.url) {
      return `• ${button.text}: ${button.url}`
    }

    if (button.sections) {
      return `• ${button.text}: ${prefix}menu all`
    }

    const command = String(button.id || '')
    return `• ${button.text}: ${
      command.startsWith(prefix) ? command : prefix + command
    }`
  })

  return [
    text,
    '',
    ...lines,
    '',
    `_${footer}_`
  ].join('\n')
}

export async function zukoSendButtons(
  zuko,
  {
    text,
    footer = zukoCfg.footer,
    buttons = [],
    header,
    image
  }
) {
  const list = buttons.slice(0, 5)

  try {
    if (list.length) {
      await sendNativeFlow(zuko, {
        text,
        footer,
        buttons: list,
        image: image || header?.thumb
      })

      return true
    }
  } catch (error) {
    zukoLog.warn(
      `Native-flow buttons failed: ${error?.message || error}`
    )
  }

  const body = fallbackText(text, footer, list)

  try {
    if (image) {
      const buffer = await resolveImage(image)

      if (buffer) {
        await zuko.sock.sendMessage(
          zuko.jid,
          { image: buffer, caption: body },
          { quoted: zuko.msg }
        )

        return false
      }
    }
  } catch (error) {
    zukoLog.warn(`Image fallback failed: ${error.message}`)
  }

  await zuko.sock.sendMessage(
    zuko.jid,
    { text: body },
    { quoted: zuko.msg }
  )

  return false
}

export async function zukoSendUrlButton(
  zuko,
  {
    text,
    footer = zukoCfg.footer,
    label,
    url
  }
) {
  try {
    return await sendNativeFlow(zuko, {
      text,
      footer,
      buttons: [
        {
          text: label || 'Open link',
          url
        }
      ]
    })
  } catch (error) {
    zukoLog.warn(`URL button failed: ${error?.message || error}`)
    return false
  }
                                             }
