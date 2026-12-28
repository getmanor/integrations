import {snapshotV2} from './devices.mjs'
import {presentV2} from './clients/device-preview.mjs'

for (const row of presentV2(snapshotV2())) console.log(row)
