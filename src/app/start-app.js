// The installed app, with every screen.
import './cards.js'
import './cards-app.js'
import { start } from './main.js'
import { openApp, pictures } from './sample.js'

start({ port: openApp(), pictures, keep: localStorage })
