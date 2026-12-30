// The page in a browser. It keeps nothing: SCR-066 allows no `localStorage`.
import './cards.js'
import { start } from './main.js'
import { openPage, pictures } from './sample.js'

start({ port: await openPage(), pictures })
