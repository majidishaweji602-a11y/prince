import naija from './naija.js'
export default {
  name: 'knack',
  aliases: 'knackvideos,kv'.split(','),
  desc: 'knackvideos search',
  async run(zuko) {
    const q = zuko.text.trim()
    zuko.args = q ? ['site', 'knackvideos', ...q.split(/\s+/)] : ['site', 'knackvideos', 'latest']
    zuko.text = zuko.args.join(' ')
    return naija.run(zuko)
  }
}
