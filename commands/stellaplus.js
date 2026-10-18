import naija from './naija.js'
export default {
  name: 'stellaplus',
  aliases: 'stella,sp'.split(','),
  desc: 'stellaplus search',
  async run(zuko) {
    const q = zuko.text.trim()
    zuko.args = q ? ['site', 'stellaplus', ...q.split(/\s+/)] : ['site', 'stellaplus', 'latest']
    zuko.text = zuko.args.join(' ')
    return naija.run(zuko)
  }
}
