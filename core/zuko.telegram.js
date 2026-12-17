// PRINCE MINI BOT — premium Telegram pairing interface.
// Uses the existing Baileys socket and shared pairing registry.
import axios from 'axios'
import { zukoHub } from './zuko.hub.js'
import { zukoStartSock, zukoIsRegistered, zukoDropSession, zukoResendWelcome } from './zuko.sock.js'
import { zukoListNumbers } from './zuko.auth.js'
import { zukoCfg } from '../config/zuko.config.js'
import { zukoLog } from '../lib/zuko.utils.js'

const token = String(process.env.TELEGRAM_BOT_TOKEN || '').trim()
const supportUrl = String(process.env.TELEGRAM_SUPPORT_URL || '').trim()\nconst adminIds = new Set(String(process.env.TELEGRAM_ADMIN_IDS || '').split(',').map(x => x.trim()).filter(Boolean))\nlet maintenanceMode = String(process.env.TELEGRAM_MAINTENANCE || '').toLowerCase() === 'true'
const api = token ? axios.create({
  baseURL: `https://api.telegram.org/bot${token}/`,
  timeout: 35000
}) : null
const VALID = /^\d{7,15}$/
const lastRequest = new Map()
const ownerByNumber = new Map()
const numberByChat = new Map()
const deliveredCodes = new Map()
const waitingForNumber = new Set()
const languageByChat = new Map()
let offset = 0
let stopped = false
let started = false

const copy = {
  sw: { welcome:'Karibu kwenye kituo rasmi cha kuunganisha WhatsApp. Chagua huduma hapa chini.', connect:'📱 Tuma namba yako pamoja na country code. Mfano: 255712345678', status:'📊 Hali ya muunganisho wako', guide:'JINSI YA KUUNGANISHA WHATSAPP', guideBody:'1. Bonyeza CONNECT WHATSAPP na tuma namba yenye country code.\n2. Subiri pairing code.\n3. Fungua WhatsApp → Linked devices → Link a device → Link with phone number.\n4. Ingiza pairing code.', support:'Kwa msaada zaidi, tumia njia rasmi ya mawasiliano ya msimamizi.', security:'🔒 Tumia namba yako mwenyewe tu. Usimpe mtu mwingine pairing code yako.', connected:'✅ WhatsApp imeunganishwa kikamilifu!', pending:'⏳ Pairing bado inaendelea. Subiri kidogo kisha angalia status.', code:'🔐 PRINCE MINI pairing code:' },
  en: { welcome:'Welcome to the official WhatsApp connection center. Choose a service below.', connect:'📱 Send your phone number with country code. Example: 255712345678', status:'📊 Your connection status', guide:'HOW TO CONNECT WHATSAPP', guideBody:'1. Tap CONNECT WHATSAPP and send your number with country code.\n2. Wait for your pairing code.\n3. Open WhatsApp → Linked devices → Link a device → Link with phone number.\n4. Enter the pairing code.', support:'For help, use the official PRINCE MINI BOT support channel.', security:'🔒 Use only your own number. Never share your pairing code.', connected:'✅ WhatsApp is connected!', pending:'⏳ Pairing is still in progress. Check again shortly.', code:'🔐 PRINCE MINI pairing code:' },
  fr: { welcome:'Bienvenue au centre officiel de connexion WhatsApp. Choisissez un service.', connect:'📱 Envoyez votre numéro avec l’indicatif du pays. Exemple : 255712345678', status:'📊 État de votre connexion', guide:'COMMENT CONNECTER WHATSAPP', guideBody:'1. Appuyez sur CONNECT WHATSAPP et envoyez votre numéro avec indicatif.\n2. Attendez le code.\n3. Ouvrez WhatsApp → Appareils connectés → Connecter un appareil → Avec un numéro.\n4. Saisissez le code.', support:'Pour obtenir de l’aide, utilisez le canal officiel PRINCE MINI BOT.', security:'🔒 Utilisez uniquement votre numéro. Ne partagez jamais votre code.', connected:'✅ WhatsApp est connecté !', pending:'⏳ Connexion en cours. Vérifiez à nouveau bientôt.', code:'🔐 Code de connexion PRINCE MINI :' },
  es: { welcome:'Bienvenido al centro oficial de conexión de WhatsApp. Elige un servicio.', connect:'📱 Envía tu número con código de país. Ejemplo: 255712345678', status:'📊 Estado de tu conexión', guide:'CÓMO CONECTAR WHATSAPP', guideBody:'1. Pulsa CONNECT WHATSAPP y envía tu número con código de país.\n2. Espera el código.\n3. Abre WhatsApp → Dispositivos vinculados → Vincular dispositivo → Con número.\n4. Introduce el código.', support:'Para recibir ayuda, usa el canal oficial de PRINCE MINI BOT.', security:'🔒 Usa solo tu propio número. Nunca compartas tu código.', connected:'✅ ¡WhatsApp está conectado!', pending:'⏳ La conexión sigue en proceso. Comprueba de nuevo pronto.', code:'🔐 Código de conexión PRINCE MINI:' },
  pt: { welcome:'Bem-vindo ao centro oficial de conexão do WhatsApp. Escolha um serviço.', connect:'📱 Envie seu número com código do país. Exemplo: 255712345678', status:'📊 Estado da sua conexão', guide:'COMO CONECTAR O WHATSAPP', guideBody:'1. Toque em CONNECT WHATSAPP e envie seu número com código do país.\n2. Aguarde o código.\n3. Abra WhatsApp → Aparelhos conectados → Conectar aparelho → Com número.\n4. Digite o código.', support:'Para obter ajuda, use o canal oficial do PRINCE MINI BOT.', security:'🔒 Use apenas seu próprio número. Nunca compartilhe seu código.', connected:'✅ WhatsApp conectado!', pending:'⏳ A conexão ainda está em andamento. Verifique novamente em breve.', code:'🔐 Código de conexão PRINCE MINI:' },
  ar: { welcome:'مرحباً بك في مركز ربط واتساب الرسمي. اختر خدمة أدناه.', connect:'📱 أرسل رقمك مع رمز الدولة. مثال: 255712345678', status:'📊 حالة الاتصال', guide:'كيفية ربط واتساب', guideBody:'1. اضغط CONNECT WHATSAPP وأرسل رقمك مع رمز الدولة.\n2. انتظر رمز الربط.\n3. افتح واتساب ← الأجهزة المرتبطة ← ربط جهاز ← الربط برقم الهاتف.\n4. أدخل الرمز.', support:'للمساعدة استخدم قناة الدعم الرسمية PRINCE MINI BOT.', security:'🔒 استخدم رقمك فقط ولا تشارك رمز الربط مع أي شخص.', connected:'✅ تم ربط واتساب!', pending:'⏳ لا يزال الربط جارياً. تحقق مرة أخرى قريباً.', code:'🔐 رمز ربط PRINCE MINI:' },
  hi: { welcome:'आधिकारिक WhatsApp कनेक्शन केंद्र में आपका स्वागत है। सेवा चुनें।', connect:'📱 देश कोड सहित अपना नंबर भेजें। उदाहरण: 255712345678', status:'📊 आपके कनेक्शन की स्थिति', guide:'WHATSAPP कैसे जोड़ें', guideBody:'1. CONNECT WHATSAPP दबाकर देश कोड सहित नंबर भेजें।\n2. कोड की प्रतीक्षा करें।\n3. WhatsApp → Linked devices → Link a device → Link with phone number खोलें।\n4. कोड दर्ज करें।', support:'सहायता के लिए PRINCE MINI BOT के आधिकारिक सहायता चैनल का उपयोग करें।', security:'🔒 केवल अपना नंबर उपयोग करें। अपना कोड किसी से साझा न करें।', connected:'✅ WhatsApp जुड़ गया है!', pending:'⏳ कनेक्शन जारी है। थोड़ी देर बाद फिर देखें।', code:'🔐 PRINCE MINI कनेक्शन कोड:' },
  de: { welcome:'Willkommen im offiziellen WhatsApp-Verbindungszentrum. Wähle einen Dienst.', connect:'📱 Sende deine Nummer mit Ländervorwahl. Beispiel: 255712345678', status:'📊 Verbindungsstatus', guide:'WHATSAPP VERBINDEN', guideBody:'1. Tippe auf CONNECT WHATSAPP und sende deine Nummer mit Ländervorwahl.\n2. Warte auf den Code.\n3. Öffne WhatsApp → Verknüpfte Geräte → Gerät hinzufügen → Mit Telefonnummer.\n4. Gib den Code ein.', support:'Nutze für Hilfe den offiziellen PRINCE MINI BOT Supportkanal.', security:'🔒 Verwende nur deine eigene Nummer. Teile deinen Code niemals.', connected:'✅ WhatsApp ist verbunden!', pending:'⏳ Verbindung läuft noch. Bitte später erneut prüfen.', code:'🔐 PRINCE MINI Verbindungscode:' },
  tr: { welcome:'Resmî WhatsApp bağlantı merkezine hoş geldin. Bir hizmet seç.', connect:'📱 Ülke koduyla telefon numaranı gönder. Örnek: 255712345678', status:'📊 Bağlantı durumun', guide:'WHATSAPP NASIL BAĞLANIR', guideBody:'1. CONNECT WHATSAPP düğmesine bas ve ülke koduyla numaranı gönder.\n2. Kodu bekle.\n3. WhatsApp → Bağlı cihazlar → Cihaz bağla → Telefon numarasıyla bağla.\n4. Kodu gir.', support:'Yardım için PRINCE MINI BOT resmî destek kanalını kullan.', security:'🔒 Yalnızca kendi numaranı kullan. Kodunu kimseyle paylaşma.', connected:'✅ WhatsApp bağlandı!', pending:'⏳ Bağlantı sürüyor. Biraz sonra tekrar kontrol et.', code:'🔐 PRINCE MINI bağlantı kodu:' },
  id: { welcome:'Selamat datang di pusat koneksi WhatsApp resmi. Pilih layanan.', connect:'📱 Kirim nomor dengan kode negara. Contoh: 255712345678', status:'📊 Status koneksi Anda', guide:'CARA MENGHUBUNGKAN WHATSAPP', guideBody:'1. Tekan CONNECT WHATSAPP dan kirim nomor dengan kode negara.\n2. Tunggu kode.\n3. Buka WhatsApp → Perangkat tertaut → Tautkan perangkat → Dengan nomor telepon.\n4. Masukkan kode.', support:'Untuk bantuan, gunakan kanal dukungan resmi PRINCE MINI BOT.', security:'🔒 Gunakan nomor Anda sendiri. Jangan bagikan kode kepada siapa pun.', connected:'✅ WhatsApp berhasil terhubung!', pending:'⏳ Koneksi masih berlangsung. Periksa kembali sebentar lagi.', code:'🔐 Kode koneksi PRINCE MINI:' },
  ru: { welcome:'Добро пожаловать в официальный центр подключения WhatsApp. Выберите услугу.', connect:'📱 Отправьте номер с кодом страны. Пример: 255712345678', status:'📊 Статус подключения', guide:'КАК ПОДКЛЮЧИТЬ WHATSAPP', guideBody:'1. Нажмите CONNECT WHATSAPP и отправьте номер с кодом страны.\n2. Дождитесь кода.\n3. Откройте WhatsApp → Связанные устройства → Привязать устройство → По номеру телефона.\n4. Введите код.', support:'Для помощи используйте официальный канал поддержки PRINCE MINI BOT.', security:'🔒 Используйте только свой номер. Никому не сообщайте код.', connected:'✅ WhatsApp подключён!', pending:'⏳ Подключение продолжается. Проверьте позже.', code:'🔐 Код подключения PRINCE MINI:' },
  ur: { welcome:'سرکاری WhatsApp کنکشن مرکز میں خوش آمدید۔ ایک خدمت منتخب کریں۔', connect:'📱 ملک کے کوڈ کے ساتھ اپنا نمبر بھیجیں۔ مثال: 255712345678', status:'📊 کنکشن کی حالت', guide:'WHATSAPP کیسے جوڑیں', guideBody:'1. CONNECT WHATSAPP دبائیں اور ملک کے کوڈ کے ساتھ نمبر بھیجیں۔\n2. کوڈ کا انتظار کریں۔\n3. WhatsApp → Linked devices → Link a device → Link with phone number کھولیں۔\n4. کوڈ درج کریں۔', support:'مدد کے لیے PRINCE MINI BOT کا سرکاری سپورٹ چینل استعمال کریں۔', security:'🔒 صرف اپنا نمبر استعمال کریں اور کوڈ کسی سے شیئر نہ کریں۔', connected:'✅ WhatsApp منسلک ہو گیا!', pending:'⏳ کنکشن جاری ہے۔ تھوڑی دیر بعد دوبارہ دیکھیں۔', code:'🔐 PRINCE MINI کنکشن کوڈ:' },
  zh: { welcome:'欢迎使用官方 WhatsApp 连接中心。请选择一项服务。', connect:'📱 请发送带国家代码的号码。例如：255712345678', status:'📊 连接状态', guide:'如何连接 WHATSAPP', guideBody:'1. 点击 CONNECT WHATSAPP 并发送带国家代码的号码。\n2. 等待配对码。\n3. 打开 WhatsApp → 已关联设备 → 关联设备 → 使用电话号码关联。\n4. 输入配对码。', support:'如需帮助，请使用 PRINCE MINI BOT 官方支持渠道。', security:'🔒 仅使用自己的号码。切勿分享配对码。', connected:'✅ WhatsApp 已连接！', pending:'⏳ 正在连接，请稍后查看。', code:'🔐 PRINCE MINI 配对码：' },
  ja: { welcome:'公式 WhatsApp 接続センターへようこそ。サービスを選択してください。', connect:'📱 国番号付きの電話番号を送信してください。例：255712345678', status:'📊 接続状態', guide:'WHATSAPP の接続方法', guideBody:'1. CONNECT WHATSAPP を押して国番号付きの番号を送信します。\n2. ペアリングコードを待ちます。\n3. WhatsApp → リンク済みデバイス → デバイスをリンク → 電話番号でリンクを開きます。\n4. コードを入力します。', support:'サポートには PRINCE MINI BOT の公式窓口をご利用ください。', security:'🔒 自分の番号だけを使用し、コードを他人に共有しないでください。', connected:'✅ WhatsApp が接続されました！', pending:'⏳ 接続処理中です。少し待ってから確認してください。', code:'🔐 PRINCE MINI ペアリングコード:' }
}
const languageNames = { sw:'🇹🇿 Kiswahili', en:'🇬🇧 English', fr:'🇫🇷 Français', es:'🇪🇸 Español', pt:'🇵🇹 Português', ar:'🇸🇦 العربية', hi:'🇮🇳 हिन्दी', de:'🇩🇪 Deutsch', tr:'🇹🇷 Türkçe', id:'🇮🇩 Bahasa Indonesia', ru:'🇷🇺 Русский', ur:'🇵🇰 اردو', zh:'🇨🇳 中文', ja:'🇯🇵 日本語' }


function lang(chatId) {
  return languageByChat.get(String(chatId)) || 'sw'
}

function menuKeyboard(chatId) {
  return {
    inline_keyboard: [
      [{ text: '🔗 CONNECT WHATSAPP', callback_data: 'connect' }],
      [{ text: '📊 CHECK STATUS', callback_data: 'status' }, { text: '📖 GUIDE', callback_data: 'guide' }],
      [{ text: '🎧 SUPPORT', callback_data: 'support' }, { text: '🌐 LANGUAGE / LUGHA', callback_data: 'languages' }],
      [{ text: '👤 MY DASHBOARD', callback_data: 'dashboard' }]
    ]
  }
}

function languageKeyboard() {
  const codes = Object.keys(languageNames)
  const rows = []
  for (let i = 0; i < codes.length; i += 2) {
    rows.push(codes.slice(i, i + 2).map(code => ({ text: languageNames[code], callback_data: `lang:${code}` })))
  }
  rows.push([{ text: '⬅️ MAIN MENU', callback_data: 'home' }])
  return { inline_keyboard: rows }
}

async function send(chatId, text, replyMarkup) {
  try {
    const payload = { chat_id: chatId, text, disable_web_page_preview: true }
    if (replyMarkup) payload.reply_markup = replyMarkup
    await api.post('sendMessage', payload)
  } catch (e) {
    zukoLog.warn(`Telegram send failed: ${e?.response?.data?.description || e.message}`)
  }
}

async function answerCallback(callbackId, text = '') {
  try {
    await api.post('answerCallbackQuery', { callback_query_id: callbackId, text })
  } catch (e) {
    zukoLog.warn(`Telegram callback response failed: ${e?.message || e}`)
  }
}

function home(chatId) {
  const language = lang(chatId)
  const title = '👑 PRINCE MINI BOT'
  return send(chatId, `${title}\n\n✨ PREMIUM WHATSAPP PAIRING CENTER\n\n${copy[language].welcome}\n\n${copy[language].security}`, menuKeyboard(chatId))
}

async function showCode(chatId, code) {
  // Telegram's copy_text button copies the code without exposing it in a URL.
  return send(chatId, `${copy[lang(chatId)].code}\n\n${code}\n\n${copy[lang(chatId)].security}`, {
    inline_keyboard: [
      [{ text: '📋 COPY CODE', copy_text: { text: String(code) } }],
      [{ text: '📊 CHECK STATUS', callback_data: 'status' }]
    ]
  })
}

async function pair(chatId, rawNumber) {
  if (maintenanceMode) return send(chatId, '🛠️ PRINCE MINI BOT is temporarily under maintenance. Please try again later.', menuKeyboard(chatId))
  const number = String(rawNumber || '').replace(/\D/g, '')
  if (!VALID.test(number) || number.startsWith('0')) {
    return send(chatId, 'Namba si sahihi. Tumia country code bila 0 ya mwanzo. Mfano: 255712345678')
  }
  const now = Date.now()
  if (now - (lastRequest.get(chatId) || 0) < 60000) {
    return send(chatId, 'Subiri dakika moja kabla ya ombi jingine la pairing.')
  }
  const otherOwner = ownerByNumber.get(number)
  if (otherOwner && String(otherOwner) !== String(chatId)) {
    return send(chatId, 'Ombi la namba hii tayari linaendelea kupitia akaunti nyingine ya Telegram.')
  }
  const existing = zukoHub.pair.get(number)
  if (existing?.status === 'ready' && existing.code) {
    ownerByNumber.set(number, chatId)
    numberByChat.set(String(chatId), number)
    return showCode(chatId, existing.code)
  }
  if (existing?.status === 'pending' && now - Number(existing.at || now) < 120000) {
    ownerByNumber.set(number, chatId)
    numberByChat.set(String(chatId), number)
    return send(chatId, 'Ombi lako bado linaendelea. Tuma /status baada ya muda mfupi.')
  }
  if (existing?.status === 'pending') zukoHub.pair.delete(number)
  lastRequest.set(chatId, now)
  ownerByNumber.set(number, chatId)
  numberByChat.set(String(chatId), number)

  try {
    const registered = await zukoIsRegistered(number)
    const live = zukoHub.sessions.get(number)
    if (registered && live?.opened) {
      return send(chatId, copy[lang(chatId)].connected, menuKeyboard(chatId))
    }
    if (!registered) {
      let total = 0
      for (const savedNumber of await zukoListNumbers()) {
        if (await zukoIsRegistered(savedNumber)) total++
      }
      if (zukoHub.sessions.size >= zukoCfg.maxSessions || total >= zukoCfg.maxSessions) {
        return send(chatId, 'Samahani, server imefikia kikomo cha sessions. Jaribu tena baadaye.')
      }
    }
    if (registered) {
      zukoHub.pair.set(number, { status: 'recovering', at: now })
      await zukoStartSock(number)
      zukoResendWelcome(number).catch(() => {})
      return send(chatId, '🔄 Tunajaribu kurejesha session iliyohifadhiwa. Angalia status baada ya muda.', menuKeyboard(chatId))
    }
    await zukoDropSession(number)
    zukoHub.pair.set(number, { status: 'pending', at: now })
    await zukoStartSock(number, { wantCode: true })
    return send(chatId, '⏳ Ombi limeanza. Pairing code itatumwa hapa ikishapatikana. Usishiriki code hiyo.')
  } catch (e) {
    zukoHub.pair.set(number, { status: 'error', error: 'Could not start pairing.', at: Date.now() })
    zukoLog.warn(`Telegram pairing start failed: ${e?.message || e}`)
    return send(chatId, 'Imeshindikana kuanzisha pairing kwa sasa. Jaribu tena baadaye.')
  }
}

async function status(chatId) {
  const number = numberByChat.get(String(chatId))
  if (!number) return send(chatId, 'Bado hujaanzisha pairing. Bonyeza CONNECT WHATSAPP kuanza.', menuKeyboard(chatId))
  const p = zukoHub.pair.get(number)
  if (p?.status === 'ready' && p.code) return showCode(chatId, p.code)
  if (zukoHub.sessions.get(number)?.opened) {
    zukoHub.pair.delete(number)
    ownerByNumber.delete(number)
    numberByChat.delete(String(chatId))
    return send(chatId, copy[lang(chatId)].connected, menuKeyboard(chatId))
  }
  if (p?.status === 'error') return send(chatId, '⚠️ Pairing haikufanikiwa. Bonyeza CONNECT WHATSAPP ujaribu tena baada ya dakika moja.', menuKeyboard(chatId))
  if (p?.status === 'recovering') return send(chatId, '🔄 Bado tunajaribu kurejesha session yako. Subiri kidogo kisha angalia tena.')
  return send(chatId, copy[lang(chatId)].pending, menuKeyboard(chatId))
}

function isAdmin(chatId) {
  return adminIds.has(String(chatId))
}

async function adminPanel(chatId) {
  if (!isAdmin(chatId)) return send(chatId, '⛔ Admin access required.')
  const pending = [...zukoHub.pair.values()].filter(item => item?.status === 'pending').length
  const ready = [...zukoHub.pair.values()].filter(item => item?.status === 'ready').length
  return send(chatId, `👑 PRINCE MINI ADMIN PANEL\\n\\n🟢 Live sessions: ${zukoHub.sessions.size}\\n⏳ Pending pairings: ${pending}\\n✅ Ready codes: ${ready}\\n🛠️ Maintenance: ${maintenanceMode ? 'ON' : 'OFF'}`, {
    inline_keyboard: [[{ text: maintenanceMode ? '🟢 DISABLE MAINTENANCE' : '🛠️ ENABLE MAINTENANCE', callback_data: 'maintenance_toggle' }], [{ text: '⬅️ MAIN MENU', callback_data: 'home' }]]
  })
}

async function callback(update) {
  const query = update.callback_query
  const chatId = query?.message?.chat?.id
  if (!chatId || query.message.chat.type !== 'private') return answerCallback(query.id)
  const action = query.data
  await answerCallback(query.id)
  if (action === 'connect') {
    waitingForNumber.add(String(chatId))
    return send(chatId, copy[lang(chatId)].connect, {
      force_reply: true,
      selective: true
    })
  }
  if (action === 'status') return status(chatId)
  if (action === 'guide') {
    const c = copy[lang(chatId)]
    return send(chatId, `📖 ${c.guide}\n\n${c.guideBody}\n\n${c.security}`, menuKeyboard(chatId))
  }
  if (action === 'support') {
    if (supportUrl) return send(chatId, '🎧 PRINCE MINI BOT SUPPORT', {
      inline_keyboard: [[{ text: 'OPEN SUPPORT', url: supportUrl }], [{ text: '⬅️ MAIN MENU', callback_data: 'home' }]]
    })
    return send(chatId, copy[lang(chatId)].support, menuKeyboard(chatId))
  }
  if (action === 'languages') return send(chatId, '🌐 CHOOSE YOUR LANGUAGE / CHAGUA LUGHA', languageKeyboard())
  if (action.startsWith('lang:')) {
    const selected = action.slice(5)
    if (copy[selected]) languageByChat.set(String(chatId), selected)
    return home(chatId)
  }
  if (action === 'dashboard') return send(chatId, `👤 PRINCE MINI USER DASHBOARD\\n\\n${numberByChat.has(String(chatId)) ? '📱 WhatsApp number: saved in this chat' : '📱 No number submitted yet'}\\n🔐 Pairing requests are private to this Telegram chat.\\n📊 Use CHECK STATUS to refresh your connection.`, menuKeyboard(chatId))
  if (action === 'admin') return adminPanel(chatId)
  if (action === 'maintenance_toggle') {
    if (!isAdmin(chatId)) return send(chatId, '⛔ Admin access required.')
    maintenanceMode = !maintenanceMode
    return adminPanel(chatId)
  }
  if (action === 'home') return home(chatId)
}

async function handle(update) {
  if (update?.callback_query) return callback(update)
  const msg = update?.message
  if (!msg?.chat?.id || msg.chat.type !== 'private' || typeof msg.text !== 'string') return
  const chatId = msg.chat.id
  const text = msg.text.trim()
  if (/^\/(start|help)(?:@\w+)?$/i.test(text)) return home(chatId)
  if (/^\/status(?:@\w+)?$/i.test(text)) return status(chatId)
  if (/^\/admin(?:@\w+)?$/i.test(text)) return adminPanel(chatId)
  if (/^\/maintenance(?:@\w+)?\s+(on|off)$/i.test(text)) {
    if (!isAdmin(chatId)) return send(chatId, '⛔ Admin access required.')
    maintenanceMode = /\son$/i.test(text)
    return adminPanel(chatId)
  }
  const match = text.match(/^\/pair(?:@\w+)?\s+([+\d\s()-]+)$/i)
  if (match) return pair(chatId, match[1])
  if (/^\/pair(?:@\w+)?$/i.test(text)) {
    waitingForNumber.add(String(chatId))
    return send(chatId, copy[lang(chatId)].connect, { force_reply: true, selective: true })
  }
  if (waitingForNumber.has(String(chatId)) && !text.startsWith('/')) {
    waitingForNumber.delete(String(chatId))
    return pair(chatId, text)
  }
  return send(chatId, 'Sijaelewa ombi. Tumia /start kuona huduma za PRINCE MINI BOT.', menuKeyboard(chatId))
}

async function deliverReadyCodes() {
  for (const [number, chatId] of ownerByNumber) {
    const p = zukoHub.pair.get(number)
    if (p?.status === 'ready' && p.code && deliveredCodes.get(number) !== p.code) {
      deliveredCodes.set(number, p.code)
      await showCode(chatId, p.code)
    }
  }
}

async function configureCommands() {
  try {
    await api.post('setMyCommands', {
      commands: [
        { command: 'start', description: 'Open PRINCE MINI pairing menu' },
        { command: 'pair', description: 'Connect your WhatsApp number' },
        { command: 'status', description: 'Check WhatsApp connection status' },
        { command: 'admin', description: 'Open admin controls (admins only)' },
        { command: 'maintenance', description: 'Admin maintenance controls' },
        { command: 'help', description: 'Pairing guide and security help' }
      ]
    })
  } catch (e) {
    zukoLog.warn(`Telegram command setup failed: ${e?.response?.data?.description || e.message}`)
  }
}

async function poll() {
  while (!stopped) {
    try {
      const response = await api.get('getUpdates', {
        params: { offset, timeout: 30, allowed_updates: ['message', 'callback_query'] }
      })
      for (const update of response.data?.result || []) {
        offset = update.update_id + 1
        await handle(update).catch(e => zukoLog.warn(`Telegram update failed: ${e?.message || e}`))
      }
    } catch (e) {
      const description = e?.response?.data?.description || e.message
      zukoLog.warn(`Telegram polling error: ${description}`)
      await new Promise(resolve => setTimeout(resolve, 5000))
    }
  }
}

export function zukoStartTelegram() {
  if (!token) {
    zukoLog.info('Telegram pairing disabled: TELEGRAM_BOT_TOKEN is not configured')
    return
  }
  if (started) return
  started = true
  stopped = false
  configureCommands().catch(() => {})
  setInterval(() => deliverReadyCodes().catch(e => zukoLog.warn(`Telegram code delivery failed: ${e?.message || e}`)), 3000).unref()
  poll().catch(e => zukoLog.err(`Telegram polling stopped: ${e?.message || e}`))
  zukoLog.ok('PRINCE MINI Telegram pairing is running')
}
