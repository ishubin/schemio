<!-- This Source Code Form is subject to the terms of the Mozilla Public
     License, v. 2.0. If a copy of the MPL was not distributed with this
     file, You can obtain one at https://mozilla.org/MPL/2.0/. -->

<template>
    <div class="scheme-editor-app">
        <SchemeEditor v-if="patch.patchedScheme && patch.isToggled"
            :key="`patched-scheme-${patch.reloadKey}`"
            :editorId="editorId"
            :scheme="patch.patchedScheme"
            :mode="mode"
            :active="active"
            :schemeReloadKey="schemeReloadKey"
            :patchIndex="patch.index"
            :editAllowed="editAllowed"
            :userStylesEnabled="userStylesEnabled"
            :projectArtEnabled="projectArtEnabled"
            :schemeTagsEnabled="schemeTagsEnabled"
            :menuOptions="menuOptions"
            :historyUndoable="historyUndoable"
            :historyRedoable="historyRedoable"
            :isSaving="isSaving"
            :modeControlEnabled="modeControlEnabled"
            :saveControlEnabled="saveControlEnabled"
            :extraTabs="extraTabs"
            :customItemMenuPanels="customItemMenuPanels"
            :contextMenuExtraProvider="contextMenuExtraProvider"
            :starterTemplates="starterTemplates"
            :screenTransform="screenTransform"
            @custom-tab-event="$emit('custom-tab-event', $event)"
            @items-selected="$emit('items-selected')"
            @items-deselected="$emit('items-deselected')"
            @new-scheme-submitted="onNewSchemeSubmitted"
            @mode-change-requested="onModeChangeRequested"
            @history-committed="$emit('patched-history-committed', $event)"
            @undo-history-requested="$emit('undo-history-requested')"
            @redo-history-requested="$emit('redo-history-requested')"
            @editor-state-changed="$emit('editor-state-changed', $event)"
            @delete-diagram-requested="$emit('delete-diagram-requested')"
            @context-menu-requested="$emit('context-menu-requested', $event)"
            @new-diagram-requested-for-item="$emit('new-diagram-requested-for-item', $event)"
        >
            <template v-slot:overlay>
                <slot name="overlay"></slot>
            </template>
        </SchemeEditor>

        <SchemeEditor v-else
            :key="`origin-scheme`"
            :editorId="editorId"
            :scheme="scheme"
            :mode="mode"
            :modified="modified"
            :active="active"
            :schemeReloadKey="schemeReloadKey"
            :editAllowed="editAllowed"
            :patchIndex="patch.index"
            :userStylesEnabled="userStylesEnabled"
            :projectArtEnabled="projectArtEnabled"
            :schemeTagsEnabled="schemeTagsEnabled"
            :menuOptions="menuOptions"
            :historyUndoable="historyUndoable"
            :historyRedoable="historyRedoable"
            :isSaving="isSaving"
            :modeControlEnabled="modeControlEnabled"
            :saveControlEnabled="saveControlEnabled"
            :extraTabs="extraTabs"
            :customItemMenuPanels="customItemMenuPanels"
            :contextMenuExtraProvider="contextMenuExtraProvider"
            :starterTemplates="starterTemplates"
            :screenTransform="screenTransform"
            @custom-tab-event="$emit('custom-tab-event', $event)"
            @items-selected="$emit('items-selected')"
            @items-deselected="$emit('items-deselected')"
            @new-scheme-submitted="onNewSchemeSubmitted"
            @mode-change-requested="onModeChangeRequested"
            @scheme-save-requested="$emit('scheme-save-requested', $event)"
            @history-committed="$emit('history-committed', $event)"
            @undo-history-requested="$emit('undo-history-requested')"
            @redo-history-requested="$emit('redo-history-requested')"
            @editor-state-changed="$emit('editor-state-changed', $event)"
            @delete-diagram-requested="$emit('delete-diagram-requested')"
            @context-menu-requested="$emit('context-menu-requested', $event)"
            @new-diagram-requested-for-item="$emit('new-diagram-requested-for-item', $event)"
        >
            <template v-slot:overlay>
                <slot name="overlay"></slot>
            </template>
        </SchemeEditor>


        <div v-if="scheme && patch.patchedScheme" class="patch-menu-wrapper">
            <div class="patch-menu-popup">
                <div v-if="patch.menuCollapsed">
                    <span @click="patch.menuCollapsed = false" style="cursor: pointer"><i class="fa-solid fa-angle-down"></i></span>
                </div>
                <div v-else>
                    <span @click="patch.menuCollapsed = true" style="cursor: pointer"><i class="fa-solid fa-angle-up"></i></span>
                    <div class="toggle-group">
                        <span class="toggle-button" :class="[patch.isToggled ? 'toggled':'']" @click="showPatchModified" title="Displays the changed document">Modified</span>
                        <span class="toggle-button" :class="[!patch.isToggled ? 'toggled':'']" @click="showPatchOrigin" title="Original document without changes" >Origin</span>
                    </div>

                    <input type="checkbox" id="chk-patch-menu-toggle-diff-coloring" :checked="patchIsDiffColoringEnabled" @input="updatePatchDiffColoring($event.target.checked)"/>
                    <label for="chk-patch-menu-toggle-diff-coloring">diff</label>

                    <ColorPicker :editorId="editorId" :color="patchAdditionsColor" @changed="updatePatchDiffColor('additions', $event)" width="16px" height="16px" hint="Additions" :disabled="!patchIsDiffColoringEnabled"></ColorPicker>
                    <ColorPicker :editorId="editorId" :color="patchDeletionsColor" @changed="updatePatchDiffColor('deletions', $event)" width="16px" height="16px" hint="Deletions" :disabled="!patchIsDiffColoringEnabled"></ColorPicker>
                    <ColorPicker :editorId="editorId" :color="patchModificationsColor" @changed="updatePatchDiffColor('modifications', $event)" width="16px" height="16px" hint="Modifications" :disabled="!patchIsDiffColoringEnabled"></ColorPicker>

                    <span class="btn btn-secondary" @click="patch.detailsModalShown = true">Show Changes</span>

                    <template v-for="(patchControl, patchControlIdx) in patchControls" :key="patchControlIdx">
                        <span v-if="overridePatchControls"
                            class="btn" :class="patchControl.css" @click="patchControl.click()"
                            >{{ patchControl.name }}</span>
                    </template>

                    <span v-if="!overridePatchControls" class="btn btn-primary" @click="applyPatch">Apply</span>
                    <span v-if="!overridePatchControls" class="btn btn-danger" @click="cancelPatch">Cancel</span>
                </div>
            </div>
        </div>

        <Modal v-if="patch.detailsModalShown" title="Patch details" @close="patch.detailsModalShown = false" :width="900">
            <PatchDetails
                :originSchemeContainer="patch.originSchemeContainer"
                :modifiedSchemeContainer="patch.modifiedSchemeContainer"
                :patch="patch.patch"
            />
        </Modal>

        <SystemMessagePanel/>

        <Debugger v-if="debuggerShown" @close="debuggerShown = false"/>
    </div>
</template>

<script>
import {registerDebuggerInitiation} from '../logger';
import Debugger from './Debugger.vue';
import SystemMessagePanel from './SystemMessagePanel.vue';
import SchemeEditor from './SchemeEditor.vue';
import { applySchemePatch } from '../scheme/patching/SchemePatch';
import { generatePatchIndex, generatePatchStatistic } from '../scheme/patching/PatchStatistic';
import ColorPicker from './editor/ColorPicker.vue';
import Modal from './Modal.vue';
import PatchDetails from './patch/PatchDetails.vue';
import SchemeContainer from '../scheme/SchemeContainer';
import EditorEventBus from './editor/EditorEventBus';
import { markRaw } from 'vue';

export default{
    components: {Debugger, SystemMessagePanel, SchemeEditor, ColorPicker, Modal, PatchDetails},

    props: {
        editorId         : {type: String, required: true},
        mode             : {type: String, default: 'view'},
        scheme           : {type: Object, default: () => null},
        editAllowed      : {type: Boolean, default: false},
        modified         : {type: Boolean, default: false},
        active           : {type: Boolean, default: true},
        userStylesEnabled: {type: Boolean, default: false},
        projectArtEnabled: {type: Boolean, default: true},
        schemeTagsEnabled: {type: Boolean, default: true},
        menuOptions      : {type: Array, default: () => []},
        schemeReloadKey  : {type: String, default: null},
        schemePatch      : {type: Object, default: null},
        historyUndoable  : { type: Boolean, required: true},
        historyRedoable  : { type: Boolean, required: true},
        isSaving         : { type: Boolean, required: true},
        // allows to switch between edit and view modes from quick helper panel
        modeControlEnabled   : { type: Boolean, default: true},
        saveControlEnabled   : { type: Boolean, default: true},
        overridePatchControls: { type: Boolean, default: false},
        patchControls        : { type: Array, default: () => []},
        extraTabs            : { type: Array, default: () => []},
        customItemMenuPanels : {type: Array, default: () => []},
        contextMenuExtraProvider: {type: Object, default: null},
        screenTransform      : {type: Object, default: null},

        // Array of starter templates ({name, iconUrl, docUrl}) that should be displayed when user starts creating a new doc
        starterTemplates : {type: Array, default: () => []},
    },

    beforeMount() {
        if (this.schemePatch) {
            this.generatePatchData(this.schemePatch);
        }
    },

    mounted() {
        registerDebuggerInitiation(() => {
            this.debuggerShown = true;
        });

        EditorEventBus.patchedSchemeUpdated.$on(this.editorId, this.onPatchedSchemeUpdated);
    },

    beforeUnmount() {
        EditorEventBus.patchedSchemeUpdated.$off(this.editorId, this.onPatchedSchemeUpdated);
    },

    data() {
        return {
            debuggerShown: false,
            patch: {
                index                  : null,
                patch                  : null,
                patchedScheme          : null,
                isToggled              : true,
                stats                  : null,
                originSchemeContainer  : null,
                modifiedSchemeContainer: null,
                detailsModalShown      : false,
                menuCollapsed          : false,
                reloadKey              : 0
            },
        };
    },

    methods: {
        onNewSchemeSubmitted(scheme, callback, errorCallback) {
            this.$emit('new-scheme-submitted', scheme, callback, errorCallback);
        },

        onPatchedSchemeUpdated(scheme) {
            this.patch.patchedScheme = scheme;
            this.patch.reloadKey++;
        },

        onModeChangeRequested(mode) {
            this.$emit('mode-change-requested', mode);
        },

        generatePatchData(patch) {
            if (this.scheme && patch) {
                this.patch.patch = patch;
                this.patch.stats = generatePatchStatistic(patch);
                this.patch.index = generatePatchIndex(this.patch.stats);

                this.patch.patchedScheme = applySchemePatch(this.scheme, patch);
                this.$emit('patch-modified-generated', this.patch.patchedScheme);
                this.showPatchModified();
                this.patch.originSchemeContainer = markRaw(new SchemeContainer(this.scheme, this.editorId, 'edit', this.$store.state.apiClient, this.$store.state.assetsPath));
                this.patch.modifiedSchemeContainer = markRaw(new SchemeContainer(this.patch.patchedScheme, this.editorId, 'edit', this.$store.state.apiClient, this.$store.state.assetsPath));
                this.$forceUpdate();
            }
        },

        updatePatchDiffColoring(enabled) {
            this.$store.dispatch('setPatchDiffColoringEnabled', enabled);
        },

        updatePatchDiffColor(changeType, color) {
            this.$store.dispatch('updatePatchDiffColor', {changeType, color});
        },

        cancelPatch() {
            this.resetPatch();
        },

        resetPatch() {
            this.patch.isToggled = false;
            this.patch.patch = null;
            this.patch.patchedScheme = null;
            this.patch.stats = null;
            this.patch.index = null;
            this.patch.originSchemeContainer = null;
            this.patch.modifiedSchemeContainer = null;
        },

        applyPatch() {
            this.$emit('patch-applied', this.patch.patchedScheme);
            this.resetPatch();
        },

        showPatchOrigin() {
            this.patch.isToggled = false;
            this.$emit('patch-origin-toggled');
        },

        showPatchModified() {
            this.patch.isToggled = true;
            this.$emit('patch-modified-toggled');
        }
    },

    computed: {
        patchIsDiffColoringEnabled() {
            return this.$store.getters.patchIsDiffColoringEnabled;
        },

        patchAdditionsColor() {
            return this.$store.getters.patchAdditionsColor;
        },
        patchDeletionsColor() {
            return this.$store.getters.patchDeletionsColor;
        },
        patchModificationsColor() {
            return this.$store.getters.patchModificationsColor;
        },
    }
}
</script>
