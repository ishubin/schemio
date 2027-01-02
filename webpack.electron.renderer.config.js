const path = require('path');
const { VueLoaderPlugin } = require('vue-loader');
const CopyWebpackPlugin = require('copy-webpack-plugin');
const webpack = require('webpack');
const rules = require('./webpack.rules.js');

rules.push({
    test: /\.css$/,
    use: [{ loader: 'style-loader' }, { loader: 'css-loader' }],
}, {
    // Ask webpack to check: If this file ends with .vue, then apply some transforms
    test: /\.vue$/,
    // don't transform node_modules folder (which don't need to be compiled)
    exclude: /(node_modules|bower_components)/,
    // Transform it with vue
    use: 'vue-loader'
});

module.exports = {
    module: {
        rules,
    },
    resolve: {
        alias: {
            vue$: 'vue/dist/vue.esm-bundler.js',
        }
    },
    // target: 'web',
    plugins: [
        new VueLoaderPlugin(),
        new webpack.DefinePlugin({
            __VUE_OPTIONS_API__: true,
            __VUE_PROD_DEVTOOLS__: false,
            __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: false,
            __BUILD_VERSION__: new Date().getTime(),
        }),
        new CopyWebpackPlugin({
            patterns: [{
                from: path.resolve(__dirname, 'assets'),
                to: path.resolve(__dirname, '.webpack/renderer', 'assets')
            }]
        })
    ]
};
