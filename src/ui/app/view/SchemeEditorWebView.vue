<!-- This Source Code Form is subject to the terms of the Mozilla Public
     License, v. 2.0. If a copy of the MPL was not distributed with this
     file, You can obtain one at https://mozilla.org/MPL/2.0/. -->
<template>
    <div class="scheme-editor-view" :class="{'diagram-404-view': is404}">
        <schemio-header>
            <template v-slot:middle-section>
                <div>
                    <ul class="header-breadcrumbs">
                        <li v-for="(crumb,  crumbIdx) in breadcrumbs">
                            <router-link v-if="crumb.kind === 'dir'" :to="`${routePrefix}/f/${crumb.path}`">
                                <i class="fas fa-folder"/>
                                {{crumb.name}}
                            </router-link>
                            <span v-if="crumb.kind === 'ellipsis'">...</span>
                            <i v-if="crumbIdx < breadcrumbs.length - 1" class="fas fa-caret-right breadcrumb-separator"></i>
                        </li>
                    </ul>
                    <div class="scheme-title" v-if="scheme">
                        <img class="icon" :src="`${assetsPath}/images/schemio-logo-white.small.png`" height="20"/>
                        <span>{{scheme.name}}</span>
                    </div>
                </div>
            </template>
            <template v-slot:loader>
                <div>
                    <div v-if="isLoading" class="loader">
                        <div class="loader-element"></div>
                    </div>
                </div>
            </template>
        </schemio-header>

        <div v-if="is404" class="middle-content">
            <h4>Sorry, requested document was not found</h4>
        </div>
        <div v-else-if="errorMessage" class="middle-content">
            <div class="msg msg-error" v-if="errorMessage">{{errorMessage}}</div>
        </div>
        <SchemioEditorWebApp v-if="scheme"
            :key="`scheme-${appReloadKey}`"
            :editorId="`scheme-${appReloadKey}`"
            :scheme="scheme"
            :userStylesEnabled="userStylesEnabled"
            :projectArtEnabled="projectArtEnabled"
            :editorMode="editorMode"
            :editAllowed="editAllowed"
            :menuOptions="menuOptions"
            :isStaticEditor="isStaticEditor"
            :isOfflineEditor="isOfflineEditor"
            :isSaving="isSaving"
            :modificationKey="modificationKey"
            :schemeReloadKey="schemeReloadKey"
            :starterTemplates="starterTemplates"
            @mode-changed="onSchemeEditorModeChanged"
            @delete-diagram-requested="deleteSchemeWarningShown = true"
            @scheme-save-requested="onSaveSchemeRequested"
            @scheme-update-requested="onSchemeUpdateRequested"
            @scheme-modified="onSchemeModified"
            @new-diagram-requested-for-item="onNewDiagramRequestedForItem($event.item, $event.isExternalComponent)"
        />

        <CreateNewSchemeModal v-if="newSchemePopup.show"
            :name="newSchemePopup.name"
            :description="newSchemePopup.description"
            @close="newSchemePopup.show = false"
            @scheme-submitted="submitNewScheme"
            />

        <modal v-if="duplicateDiagramModal.shown" title="Duplicate diagram" @close="duplicateDiagramModal.shown = false" @primary-submit="duplicateDiagram()" primaryButton="Create copy">
            <p>
                Duplicate current diagram in a new file
            </p>
            <input type="text" class="textfield" placeholder="Name" v-model="duplicateDiagramModal.name"/>
            <div v-if="duplicateDiagramModal.errorMessage" class="msg msg-error">
                {{duplicateDiagramModal.errorMessage}}
            </div>
        </modal>

        <modal v-if="deleteSchemeWarningShown" title="Delete diagram" primaryButton="Delete" @close="deleteSchemeWarningShown = false" @primary-submit="deleteScheme()">
            Are you sure you want to delete <b>{{scheme.name}}</b> scheme?
        </modal>

        <export-as-link-modal v-if="exportAsLinkModalShown" :scheme="scheme" @close="exportAsLinkModalShown = false"/>

        <div class="document-update-notifier" v-if="updateNotifier.shown">
            <h4><i class="fa-solid fa-triangle-exclamation"></i> Conflict Detected</h4>
            The document was updated by another user.
            <div class="document-update-notifier-buttons">
                <span class="btn btn-primary" @click="updatedDocumentMerge"><i class="fa-solid fa-code-pull-request"></i> Merge changes</span>
                <span class="btn btn-success" @click="updatedDocumentKeepMine"><i class="fa-solid fa-check"></i> Keep mine (overwrite)</span>
                <span class="btn btn-danger" @click="updatedDocumentDiscardMyChanges"><i class="fa-solid fa-xmark"></i> Discard my changes</span>
            </div>
            <span class="icon-close" @click="updatedDocumentKeepMine"><i class="fas fa-times"></i></span>
        </div>
    </div>
</template>
<script>
import JSZip from 'jszip';
import {forEach} from '../../collections';
import StoreUtils from '../../store/StoreUtils';
import utils from '../../utils';
import { enrichSchemeWithDefaults, prepareSchemeForSaving } from '../../scheme/Scheme';
import shortid from 'shortid';
import { createHasher } from '../../url/hasher';
import Modal from '../../components/Modal.vue';
import CreateNewSchemeModal from '../../components/CreateNewSchemeModal.vue';
import ExportAsLinkModal from '../../components/editor/ExportAsLinkModal.vue';
import {stripAllHtml} from '../../../htmlSanitize';
import EditorEventBus from '../../components/editor/EditorEventBus';
import {diagramImageExporter} from '../../diagramExporter';
import SchemioEditorWebApp from '../../components/SchemioEditorWebApp.vue';
import { createWebsocketDocumentWatcher } from '../../websocketwatcher';
import { applySchemePatch } from '../../scheme/patching/SchemePatch';
import { generateSchemePatch } from '../../scheme/patching/SchemePatch';
import { markRaw } from 'vue';


const DOCUMENT_UPDATE_WATCHER_MIN_TIME = 3000.0;

function loadOfflineScheme() {
    const offlineSchemeEncoded = window.localStorage.getItem('offlineScheme');
    if (offlineSchemeEncoded) {
        try {
            return JSON.parse(offlineSchemeEncoded);
        } catch (err) {
        }
    }
    return {};
}

export default {
    components: {
        Modal, CreateNewSchemeModal,
        'export-as-link-modal': ExportAsLinkModal,
        SchemioEditorWebApp
    },

    props: {
        clientProvider   : {type: Object,  required: true},
        websocketEnabled : {type: Boolean, default: true},
        isOfflineEditor  : {type: Boolean, default: false},
        editAllowed      : {type: Boolean, default: true},
        userStylesEnabled: {type: Boolean, default: true},
        projectArtEnabled: {type: Boolean, default: true},

        // Array of starter templates ({name, iconUrl, docUrl}) that should be displayed when user starts creating a new doc
        starterTemplates : {type: Array, default: () => []},
    },

    beforeMount() {
        const pageParams = this.hasher.decodeURLHash(window.location.hash);
        if (this.editAllowed && pageParams.m && pageParams.m === 'edit') {
            this.editorMode = 'edit';
        } else {
            this.editorMode = 'view';
        }

        this.isLoading = true;
        if (this.clientProvider.type === 'static') {
            this.isStaticEditor = true;
        }

        let chain = this.clientProvider.create()
        .then(apiClient => {
            this.$store.dispatch('setApiClient', apiClient);
            this.apiClient = markRaw(apiClient);
            return apiClient;
        });

        if (this.clientProvider.type === 'offline') {
            chain = chain.then(apiClient => {
                this.loadSchemeFromLink();
                this.isLoading = false;
            });
        } else {
            chain = chain.then(apiClient => apiClient.getScheme(this.schemeId))
            .then(schemeDetails => {
                this.isLoading = false;
                this.path = schemeDetails.folderPath;
                this.buildBreadcrumbs(schemeDetails.folderPath);

                const scheme = schemeDetails.scheme;
                enrichSchemeWithDefaults(scheme);

                this.scheme = scheme;
                this.originScheme = utils.clone(scheme);

                if (schemeDetails.viewOnly) {
                    this.shouldAllowEdit = false;
                }
            });
        }

        chain.catch(err => {
            this.isLoading = false;
            if (err.response && err.response.status === 404) {
                this.is404 = true;
            } else {
                console.error(err);
                this.errorMessage = 'Oops, something went wrong';
            }
        });


        if (this.schemeId && this.documentWatcher) {
            this.documentWatcher.watchDocument(this.schemeId);
        }
    },

    beforeUnmount() {
        if (this.documentWatcher) {
            this.documentWatcher.close();
        }
    },

    created() {
        // WebSocket used for watching for updates to the diagrams
        if (this.websocketEnabled && !this.isOfflineEditor) {
            const wsProtocol = document.location.protocol === 'https:' ? 'wss:' : 'ws:';
            this.documentWatcher = createWebsocketDocumentWatcher({
                url: `${wsProtocol}//${document.location.host}`,
                onUpdate: (docId, content) => {
                    this.onDocumentWatcherUpdate(docId, content);
                }
            });
        }
    },

    data() {
        const schemeId = this.$route.params.schemeId;
        const scheme = this.isOfflineEditor ? loadOfflineScheme() : null;

        if (scheme) {
            enrichSchemeWithDefaults(scheme);
        }

        return {
            hasher: markRaw(createHasher(this.$router ? this.$router.mode : 'history')),
            schemeId: schemeId,
            path: '',
            breadcrumbs: [],
            isStaticEditor: false,
            scheme: scheme,
            // used for tracking changes and merging them with the updated document on the backend
            originScheme: utils.clone(scheme),
            apiClient: null,
            is404: false,
            errorMessage: null,
            isLoading: false,
            isSaving: false,
            modified: false,

            // the time from performance.now() of the last save
            lastSaveTime: 0,
            modificationKey: '',
            editorMode: 'view',

            appReloadKey: shortid.generate(),
            schemeReloadKey: shortid.generate(),

            updateNotifier: {
                shown: false,
                // the latest updated document on the backend
                scheme: null,
            },

            newSchemePopup: {
                name: '',
                description: '',
                show: false,
                // item for which new diagram was requested
                item: null
            },

            duplicateDiagramModal: {
                shown: false,
                name: '',
                errorMessage: null
            },

            menuOptions: [
                {name: 'New diagram',       callback: () => {
                    this.newSchemePopup.item = null;
                    this.newSchemePopup.show = true;
                },  iconClass: 'fas fa-file', disabled: !this.editAllowed || this.isOfflineEditor || this.clientProvider.type === 'static'},
                {name: 'Duplicate diagram', callback: () => this.showDuplicateDiagramModal(), iconClass: 'fas fa-copy', disabled: !this.editAllowed || this.isStaticEditor || this.isOfflineEditor},
                {name: 'Delete diagram',    callback: () => {this.deleteSchemeWarningShown = true}, iconClass: 'fas fa-trash', disabled: !this.editAllowed || this.isStaticEditor || this.isOfflineEditor},
                {name: 'Export as link',    callback: () => {this.exportAsLinkModalShown = true}, iconClass: 'fas fa-file-export'},
            ],

            exportAsLinkModalShown: false,

            deleteSchemeWarningShown: false,
        };
    },

    methods: {
        updatedDocumentMerge() {
            if (!this.originScheme || !this.updateNotifier.scheme) {
                return;
            }

            const patch = generateSchemePatch(this.originScheme, this.scheme);
            const mergedScheme = applySchemePatch(this.updateNotifier.scheme, patch);
            enrichSchemeWithDefaults(mergedScheme);
            this.scheme = mergedScheme;
            EditorEventBus.schemeRebased.$emit(`scheme-${this.appReloadKey}`, mergedScheme);
            this.updateNotifier.shown = false;
            this.updateNotifier.scheme = null;
        },

        updatedDocumentKeepMine() {
            this.updateNotifier.shown = false;
            this.updateNotifier.scheme = null;
        },

        updatedDocumentDiscardMyChanges() {
            this.scheme = this.updateNotifier.scheme;
            this.appReloadKey = shortid.generate();
            this.updateNotifier.shown = false;
            this.updateNotifier.scheme = null;
        },

        onDocumentWatcherUpdate(schemeId, content) {
            if (schemeId !== this.schemeId) {
                return;
            }

            const timeDiff = performance.now() - this.lastSaveTime;
            if (this.isSaving || timeDiff < DOCUMENT_UPDATE_WATCHER_MIN_TIME) {
                return;
            }

            const scheme = JSON.parse(content);
            enrichSchemeWithDefaults(scheme);

            if (this.modified) {
                this.updateNotifier.shown = true;
                this.updateNotifier.scheme = scheme;
                return;
            }

            this.scheme = scheme;
            this.appReloadKey = shortid.generate();
        },

        buildBreadcrumbs(path) {
            if (!path) {
                path = '';
            }

            // checking whether breadcrumbs were already genereated
            // TODO rewrite all clients to generate breadcrumbs upfront so that we don't have to rely on this inconsistency
            if (Array.isArray(path)) {
                this.breadcrumbs = path;
                return;
            }

            const folders = path.split('/');

            const breadcrumbs = [];

            let folderPath = '';
            forEach(folders, folder => {
                if (folder === '') {
                    return;
                }

                if (folderPath === '') {
                    folderPath = folder;
                } else {
                    folderPath = `${folderPath}/${folder}`;
                }
                breadcrumbs.push({
                    kind: 'dir',
                    name: folder,
                    path: folderPath
                });
            });

            if (breadcrumbs.length > 2) {
                breadcrumbs.splice(1, breadcrumbs.length - 2);
                breadcrumbs.splice(1, 0, {
                    kind: 'ellipsis'
                });
            }
            this.breadcrumbs = breadcrumbs;
        },

        submitNewScheme(scheme) {
            this.newSchemePopup.show = false;
            return this.apiClient.createNewScheme(this.path, scheme)
            .then(createdScheme => {
                if (this.newSchemePopup.item) {
                    const item = this.newSchemePopup.item;
                    if (item.shape === 'component') {
                        item.shapeProps.schemeId = createdScheme.id;
                        EditorEventBus.item.changed.specific.$emit(`scheme-${this.appReloadKey}`, item.id, 'shapeProps.schemeId');
                    } else {
                        if (!item.links) {
                            item.links = [];
                        }
                        item.links.push({
                            title: createdScheme.name,
                            url: `/docs/${createdScheme.id}`,
                            type: 'doc'
                        });
                    }
                    EditorEventBus.schemeChangeCommitted.$emit(`scheme-${this.appReloadKey}`);
                    this.newSchemePopup.item = null;
                }
                const isHistoryMode = this.$router && this.$router.mode === 'history';
                const publicLink = isHistoryMode ?  `/docs/${createdScheme.id}#m=edit` : `#/docs/${createdScheme.id}?m=edit`
                window.open(publicLink, '_blank');
            })
            .catch(err => {
                console.error('Failed to create new diagram', err);
                StoreUtils.addErrorSystemMessage(this.$store, 'Failed to create new diagram');
                if (errorCallback) {
                    errorCallback();
                }
            });
        },

        loadSchemeFromLink() {
            const mode = this.$router ? this.$router.mode : 'history';
            const chars = {'.': '+', '_': '/', '-': '='};

            const pageParams = createHasher(mode).decodeURLHash(window.location.hash);

            if (pageParams.doc) {
                const content = pageParams.doc.replace(/[\._\-]/g, m => chars[m]);
                JSZip.loadAsync(content, {base64: true})
                .then(zip => {
                    if (zip.files['doc.json']) {
                        return zip.files['doc.json'].async('text');
                    } else {
                        throw new Error('Missing doc.json file');
                    }
                })
                .then(text => {
                    this.scheme = JSON.parse(text);
                    this.appReloadKey = shortid.generate();
                })
                .catch(err => {
                    console.error(err);
                    StoreUtils.addErrorSystemMessage(this.$store, 'Failed to load document from URL', 'link-loader');
                });
            }
        },

        showDuplicateDiagramModal() {
            this.duplicateDiagramModal.name = this.scheme.name + ' Copy';
            this.duplicateDiagramModal.errorMessage = null;
            this.duplicateDiagramModal.shown = true;
        },

        duplicateDiagram() {
            const name = this.duplicateDiagramModal.name.trim();
            if (!name) {
                this.duplicateDiagramModal.errorMessage = 'Name should not be empty';
                return;
            }

            const scheme = utils.clone(this.scheme);
            scheme.id = null;
            scheme.name = name;
            this.submitNewScheme(scheme).then(() => {
                this.duplicateDiagramModal.shown = false;
            })
            .catch(err => {
                this.duplicateDiagramModal.errorMessage = 'Oops, something went wrong.';
            });
        },

        deleteScheme() {
            this.$store.state.apiClient.deleteScheme(this.scheme.id).then(() => {
                this.$router.push('/');
            });
        },

        onNewDiagramRequestedForItem(item, isExternalComponent) {
            this.newSchemePopup.name = item.name;
            this.newSchemePopup.description = item.description;
            if (isExternalComponent && item.shape === 'component') {
                const title = stripAllHtml(item.textSlots.body.text);
                if (title.length > 0) {
                    this.newSchemePopup.name = title;
                }
            }
            this.newSchemePopup.item = item;
            this.newSchemePopup.show = true;
        },

        onSchemeEditorModeChanged(mode) {
            const pageParams = this.hasher.decodeURLHash(window.location.hash);
            pageParams.m = mode;
            this.hasher.changeURLHash(pageParams);
        },

        onSaveSchemeRequested(scheme) {
            this.$store.dispatch('clearStatusMessage');
            this.isSaving = true;


            if (!this.$store.state.apiClient || !this.$store.state.apiClient.saveScheme) {
                return;
            }
            diagramImageExporter(scheme.items)
            .exportImage({
                width: 400,
                height: 300,
                format: 'png',
                backgroundColor: scheme.style.backgroundColor
            })
            .catch(err => {
                console.error(err);
                return null;
            })
            .then(preview => {
                return this.$store.state.apiClient.saveScheme(prepareSchemeForSaving(scheme))
                .then(() => preview);
            })
            .then(preview => {
                this.modificationKey = shortid.generate();

                // it is not a big deal if it fails to save preview
                if (this.scheme.id && preview && this.$store.state.apiClient && this.$store.state.apiClient.uploadSchemePreview) {
                    this.$store.state.apiClient.uploadSchemePreview(this.scheme.id, preview, 'png');
                }
                this.lastSaveTime = performance.now();
                this.isSaving = false;
                this.modified = false;
                this.originScheme = utils.clone(this.scheme);
            })
            .catch(err => {
                this.$store.dispatch('setErrorStatusMessage', 'Failed to save, please try again');
                this.lastSaveTime = performance.now();
                this.isSaving = false;
            });
        },

        onSchemeUpdateRequested(scheme) {
            this.scheme = scheme;
            this.schemeReloadKey = shortid.generate();
        },

        onSchemeModified(scheme) {
            this.modified = true;
        }
    },
    computed: {
        assetsPath() {
            return this.$store.getters.assetsPath;
        },
        routePrefix() {
            return this.$store.getters.routePrefix;
        }
    },

}
</script>