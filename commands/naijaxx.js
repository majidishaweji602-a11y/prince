import naija from './naija.js'
export default {
  name: 'naijaxx',
  aliases: 'nj,xx'.split(','),
  desc: 'naijaxx search',
  async run(zuko) {
    const q = zuko.text.trim()
    zuko.args = q ? ['site', 'naijaxx', ...q.split(/\s+/)] : ['site', 'naijaxx', 'latest']
    zuko.text = zuko.args.join(' ')
    return naija.run(zuko)
  }
}
