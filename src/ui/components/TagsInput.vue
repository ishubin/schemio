<!-- This Source Code Form is subject to the terms of the Mozilla Public
     License, v. 2.0. If a copy of the MPL was not distributed with this
     file, You can obtain one at https://mozilla.org/MPL/2.0/. -->

<!--
    Reimplementing vue-tags-input because the original library is not supported in Vue 3
-->
<template>
    <div class="vue-tags-input" :class="{'ti-focus': focused}">
        <div class="input">
            <ul class="tags">
                <li v-for="(tag, index) in tagsCopy" :key="index" class="tag"
                    :class="{'deletion-mark': deletionMark === index}">
                    <div class="content">
                        <div class="tag-center">
                            <span>{{ tag.text }}</span>
                        </div>
                    </div>
                    <div class="actions">
                        <i class="tag-delete" @click="performDeleteTag(index)">&#215;</i>
                    </div>
                </li>
                <li class="new-tag-input-wrapper">
                    <input class="new-tag-input" type="text" size="1" ref="newTagInput"
                        :placeholder="placeholder" :value="newTag"
                        @keydown="onKeydown" @input="updateNewTag" @paste="addTagsFromPaste"
                        @focus="onFocus" @click="selectedItem = null"/>
                </li>
            </ul>
        </div>
        <div class="autocomplete" v-if="autocompleteOpen" @mouseout="selectedItem = null">
            <ul>
                <li v-for="(item, index) in filteredAutocompleteItems" :key="index" class="item"
                    :class="{'selected-item': selectedItem === index}"
                    @mouseover="selectedItem = index">
                    <div @click="performAddTags(item)">{{ item.text }}</div>
                </li>
            </ul>
        </div>
    </div>
</template>

<script>
export default {
    name: 'TagsInput',
    props: {
        // Vue 2 v-model
        value: {type: String, default: undefined},
        // Vue 3 v-model
        modelValue: {type: String, default: undefined},
        tags: {type: Array, default: () => []},
        autocompleteItems: {type: Array, default: () => []},
        placeholder: {type: String, default: 'Add Tag'},
        separators: {type: Array, default: () => [';']},
        avoidAddingDuplicates: {type: Boolean, default: true},
        addOnBlur: {type: Boolean, default: true},
    },
    emits: ['input', 'update:modelValue', 'tags-changed'],

    data() {
        return {
            newTag: '',
            tagsCopy: [],
            focused: false,
            selectedItem: null,
            deletionMark: null,
            deletionMarkTime: null,
        };
    },

    computed: {
        filteredAutocompleteItems() {
            return this.autocompleteItems.filter(item => {
                return !this.tagsCopy.some(tag => tag.text === item.text);
            });
        },

        autocompleteOpen() {
            return !!this.newTag && this.newTag.length >= 1
                && this.filteredAutocompleteItems.length > 0
                && this.focused;
        },
    },

    watch: {
        value(newValue) {
            if (newValue !== undefined) {
                this.newTag = newValue;
                this.selectedItem = null;
            }
        },
        modelValue(newValue) {
            if (newValue !== undefined) {
                this.newTag = newValue;
                this.selectedItem = null;
            }
        },
        tags: {
            handler() {
                this.initTags();
            },
            deep: true,
        },
        autocompleteOpen(open) {
            if (open) {
                this.selectedItem = null;
            }
        },
    },

    created() {
        this.newTag = this.modelValue !== undefined ? this.modelValue : (this.value || '');
        this.initTags();
    },

    mounted() {
        // hides autocomplete and applies add-on-blur when clicking outside
        document.addEventListener('click', this.blurred);
    },

    beforeUnmount() {
        this.removeListeners();
    },

    methods: {
        removeListeners() {
            document.removeEventListener('click', this.blurred);
            clearTimeout(this.deletionMarkTime);
        },

        initTags() {
            this.tagsCopy = this.tags.map(tag => ({text: tag.text}));
        },

        emitInput(value) {
            this.$emit('input', value);             // Vue 2 v-model
            this.$emit('update:modelValue', value); // Vue 3 v-model
        },

        updateNewTag(event) {
            this.newTag = event.target.value;
            this.selectedItem = null;
            this.emitInput(this.newTag);
        },

        onFocus() {
            this.focused = true;
        },

        blurred(event) {
            // if the click occurs on tagsinput -> don't hide
            if (this.$el.contains(event.target)) {
                return;
            }
            if (this.addOnBlur && this.focused) {
                this.performAddTags(this.newTag);
            }
            this.focused = false;
        },

        onKeydown(event) {
            const key = event.key;
            if (key === 'Enter') {
                event.preventDefault();
                const item = this.selectedItem !== null
                    ? this.filteredAutocompleteItems[this.selectedItem]
                    : null;
                this.performAddTags(item || this.newTag);
            } else if (key === 'Backspace') {
                this.invokeDelete();
            } else if (key === 'ArrowUp') {
                if (this.filteredAutocompleteItems.length > 0) {
                    event.preventDefault();
                    this.selectItem('before');
                }
            } else if (key === 'ArrowDown') {
                if (this.filteredAutocompleteItems.length > 0) {
                    event.preventDefault();
                    this.selectItem('after');
                }
            }
        },

        selectItem(method) {
            const items = this.filteredAutocompleteItems;
            const lastItem = items.length - 1;
            if (this.selectedItem === null) {
                this.selectedItem = 0;
            } else if (method === 'before' && this.selectedItem === 0) {
                this.selectedItem = lastItem;
            } else if (method === 'after' && this.selectedItem === lastItem) {
                this.selectedItem = 0;
            } else {
                this.selectedItem = method === 'after' ? this.selectedItem + 1 : this.selectedItem - 1;
            }
        },

        createTagTexts(string) {
            const regex = new RegExp(this.separators.map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'));
            return string.split(regex).map(text => ({text}));
        },

        performAddTags(tag) {
            let tags = [];
            if (typeof tag === 'object' && tag !== null) {
                tags = [tag];
            } else if (typeof tag === 'string') {
                if (tag.trim().length === 0) {
                    return;
                }
                tags = this.createTagTexts(tag);
            } else {
                return;
            }
            tags.forEach(t => this.addTag(t));
        },

        addTag(tag) {
            const text = (tag.text || '').trim();
            if (!text) {
                return;
            }
            if (this.avoidAddingDuplicates && this.tagsCopy.some(t => t.text === text)) {
                return;
            }
            this.newTag = '';
            this.emitInput('');
            this.selectedItem = null;
            this.tagsCopy.push({text});
            this.$emit('tags-changed', this.tagsCopy);
        },

        performDeleteTag(index) {
            this.deletionMark = null;
            clearTimeout(this.deletionMarkTime);
            this.tagsCopy.splice(index, 1);
            this.$emit('tags-changed', this.tagsCopy);
        },

        invokeDelete() {
            // only delete tags on backspace when the input is empty
            if (this.newTag.length > 0) {
                return;
            }
            const lastIndex = this.tagsCopy.length - 1;
            if (lastIndex < 0) {
                return;
            }
            if (this.deletionMark === null) {
                // first backspace marks the last tag, second one deletes it
                this.deletionMark = lastIndex;
                clearTimeout(this.deletionMarkTime);
                this.deletionMarkTime = setTimeout(() => {
                    this.deletionMark = null;
                }, 1000);
            } else {
                this.performDeleteTag(lastIndex);
            }
        },

        addTagsFromPaste() {
            setTimeout(() => this.performAddTags(this.newTag), 10);
        },
    },
};
</script>
