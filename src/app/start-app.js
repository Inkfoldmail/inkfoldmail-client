// The installed app, with every screen.
import './cards.js'
import './cards-app.js'
import { start } from './main.js'
import * as sample from './sample.js'

start({ ...sample, keep: localStorage })
