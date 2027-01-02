/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import '../typedef';

export default {
    toggleAutoRemount(store) {
        store.dispatch('toggleAutoRemount');
    },

    togglePivot(store) {
        store.dispatch('togglePivot');
    },

    toggleItemDetailMarkers(store) {
        store.dispatch('toggleItemDetailMarkers');
    },

    addInfoSystemMessage(store, message, id, iconClass = null) {
        store.dispatch('addSystemMessage', { status: 'info', message, id, iconClass });
    },

    addErrorSystemMessage(store, message, id, iconClass = null) {
        store.dispatch('addSystemMessage', { status: 'error', message, id, iconClass });
    },

    removeSystemMessage(store, id) {
        store.dispatch('removeSystemMessage', id);
    },

    setDefaultConnectorSmoothing(store, smoothing) {
        store.dispatch('setDefaultConnectorSmoothing', smoothing);
    },

    copyItemStyle(store, item) {
        store.dispatch('copyItemStyle', item);
    },

    addArtPack(store, artPackId, artPack) {
        store.dispatch('addArtPack', {artPack, artPackId});
    },

    removeArtPack(store, artPackId) {
        store.dispatch('removeArtPack', artPackId);
    },

    registerShapeGroupId(store, shapeGroupId) {
        store.dispatch('registerShapeGroupId', shapeGroupId);
    }
}