import {present} from './clients/web-preview.mjs'
import {snapshot} from './lab.mjs'
console.log(present(snapshot()).join('\n'))
