/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import {createHasher} from './url/hasher.js';
import SchemioEditorWebApp from './components/SchemioEditorWebApp.vue';
import Modal from './components/Modal.vue';
import Pagination from './components/Pagination.vue';
import CreateNewSchemeModal from './components/CreateNewSchemeModal.vue';
import EditorEventBus from './components/editor/EditorEventBus';
import { snapshotSvg } from './svgPreview.js';
import { getBoundingBoxOfItems, localPointOnItem, localToWorldItemArea, worldPointOnItem, alignItemAreaToWorldArea } from './scheme/ItemMath.js';
import { traverseItems } from './scheme/Item.js';
import Dropdown from './components/Dropdown.vue';
import MenuDropdown from './components/MenuDropdown.vue';
import { applySchemePatch } from './scheme/patching/SchemePatch.js';
import { generatePatchIndex, generatePatchStatistic } from './scheme/patching/PatchStatistic.js';
import { enrichSchemeWithDefaults } from './scheme/Scheme.js';
import htmlSanitize from '../htmlSanitize.js';
import RichTextEditor from './components/editor/text-editor/RichTextEditor.vue';
import utils from './utils.js';
import {InMemoryCache, LimitedSettingsStorage} from './LimitedSettingsStorage.js'
import { diagramImageExporter } from './diagramExporter.js';
import { compileItemTemplate } from './components/editor/items/ItemTemplate.js';
import ColorPicker from './components/editor/ColorPicker.vue';
import { createWebsocketDocumentWatcher } from './websocketwatcher.js';
import Shape from './components/editor/items/shapes/Shape.js';
import SchemeContainer from './scheme/SchemeContainer.js';
import { StoreConfig } from './store/StoreConfig.js';
import { generateSchemePatch } from './scheme/patching/SchemePatch.js';

const getObjectProperty = utils.getObjectProperty;

export {
    // components
    Modal, CreateNewSchemeModal, EditorEventBus, SchemioEditorWebApp,
    StoreConfig, Dropdown, MenuDropdown, Pagination, RichTextEditor, ColorPicker, Shape,
    // utils
    getObjectProperty,
    createHasher,
    snapshotSvg,
    compileItemTemplate,
    diagramImageExporter,
    getBoundingBoxOfItems,
    traverseItems,
    enrichSchemeWithDefaults,
    createWebsocketDocumentWatcher,
    htmlSanitize,
    LimitedSettingsStorage,
    InMemoryCache,
    SchemeContainer,
    worldPointOnItem,
    localPointOnItem,
    localToWorldItemArea,
    alignItemAreaToWorldArea,
    // patcher
    applySchemePatch,
    generateSchemePatch,
    generatePatchIndex,
    generatePatchStatistic
};
