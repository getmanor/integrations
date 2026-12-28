import * as fern from './providers/fern.mjs'
import * as frost from './providers/frost.mjs'
import * as kasa from './providers/kasa-example.mjs'
import * as meadow from './providers/meadow.mjs'

// Only explicitly registered adapters participate. Review new code before running it.
export const adapters = [kasa, meadow, fern, frost]
