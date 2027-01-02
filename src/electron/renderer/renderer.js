/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// const appElem = document.getElementById( 'app' );
// appElem.innerHTML = '<h1>Hi World!</h1>';


import { createApp } from 'vue';
import ElectronApp from './ElectronApp.vue';
import store from '../../ui/store/Store.js';
import '../static/electron.css';
import { electronAPICLient } from './electronAPIClient';

store.dispatch('setApiClient', electronAPICLient());
// Use media:// protocol for assets so they work in packaged app
// The media://assets/ protocol is handled by the main process and serves files
// from the .webpack/renderer/assets directory (copied by CopyWebpackPlugin)
store.dispatch('setAssetsPath', 'media://assets/');

const app = createApp(ElectronApp);
app.use(store);
app.mount('#app');
