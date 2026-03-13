
const css = ["./assets/vuetify.a9054ee9.css","./assets/index.c034ac31.css"]
const pre = ["./assets/vue.14406f60.js","./assets/vuetify.d53d4ed0.js"]

const head = document.getElementsByTagName('head')[0]
css.forEach(f => {
  const html = '<link rel="stylesheet" href="' + f + '">'
  head.insertAdjacentHTML('beforeend', html)
})
pre.forEach(f => {
  const html = '<link rel="modulepreload" href="' + f + '">'
  head.insertAdjacentHTML('beforeend', html)
})
import "./assets/index.20c723ee.js"
      