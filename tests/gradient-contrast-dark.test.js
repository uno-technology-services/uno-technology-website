#!/usr/bin/env node
'use strict';
/* Same gradient-contrast scan as gradient-contrast.test.js, with the dark theme on (theme keys set before load). */
process.env.GC_THEME = 'dark';
require('./gradient-contrast.test.js');
