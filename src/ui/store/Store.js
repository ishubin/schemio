import Vue from 'vue';
import Vuex from "vuex";
import { StoreConfig } from "./StoreConfig";

Vue.use(Vuex);

const store = new Vuex.Store(StoreConfig);
export default store;