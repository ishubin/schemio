/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// This is an entry point for schemio bundle that is used for Google Drive based Schemio app

import { createApp } from 'vue';
import { createRouter, createWebHashHistory } from 'vue-router';
import App from './app/App.vue';
import FolderView from './app/view/FolderView.vue';
import SearchView from './app/view/SearchView.vue';
import AboutView from './app/view/AboutView.vue';
import store from './store/Store.js';
import SchemeEditorWebView from './app/view/SchemeEditorWebView.vue';
import NotFoundView from './app/view/NotFoundView.vue';
import Header from './app/components/HeaderDrive.vue';
import Footer from './app/components/FooterDrive.vue';
import HomeDriveView from './app/view/HomeDriveView.vue';
import { googleDriveClientProvider } from './app/client/googleDriveClient';
import { offlineClientProvider } from './app/client/offlineClient';
import { initGoogleAPI } from './googleApi';
import { defaultStarterTemplates } from './components/editor/DefaultStarterTemplates.js';


initGoogleAPI();

function route(name, path, component, props) {
    return { name, path, component, props };
}

const routes = [
    route('SchemeEditorWebView',       '/docs/:schemeId',   SchemeEditorWebView, {
        clientProvider: googleDriveClientProvider,
        websocketEnabled: false,
        userStylesEnabled: false,
        projectArtEnabled: false,
        starterTemplates: defaultStarterTemplates
    }),
    route('OfflineSchemeEditorWebView','/offline-editor',   SchemeEditorWebView, {
        clientProvider: offlineClientProvider,
        websocketEnabled: false,
        isOfflineEditor: true,
        userStylesEnabled: false,
        projectArtEnabled: false,
        starterTemplates: defaultStarterTemplates
    }),
    route('AboutView',              '/about',            AboutView),
    route('NotFoundView',           '/not-found',        NotFoundView),
    route('HomeView',               '/',                 HomeDriveView),
    route('SearchView',             '/search',           SearchView, {clientProvider: googleDriveClientProvider}),
    route('FolderView',             '/f/:pathMatch(.*)*', FolderView, {clientProvider: googleDriveClientProvider}),
    { path: '/:pathMatch(.*)*', redirect: '/not-found'}
];


const router = createRouter({
    history: createWebHashHistory(),
    routes: routes,
});
// vue-router 4 removed router.mode; app code reads this.$router.mode
router.mode = 'hash';


const app = createApp(App);
app.use(store);
app.use(router);
app.component('schemio-header', Header);
app.component('schemio-footer', Footer);
app.mount('#app');
