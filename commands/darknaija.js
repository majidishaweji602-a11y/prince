import naija from './naija.js'
export default {
  name: 'darknaija',
  aliases: 'dn,darkn'.split(','),
  desc: 'darknaija search',
  async run(zuko) {
    const q = zuko.text.trim()
    zuko.args = q ? ['site', 'darknaija', ...q.split(/\s+/)] : ['site', 'darknaija', 'latest']
    zuko.text = zuko.args.join(' ')
    return naija.run(zuko)
  }
}
