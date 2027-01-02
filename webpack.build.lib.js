const { VueLoaderPlugin } = require('vue-loader');
const webpack = require('webpack');
const path = require('path');

module.exports = {
    mode: 'production',
    entry: './src/ui/main.js',
    output: {
        path: path.resolve(__dirname, 'dist/lib'),
        filename: 'schemio.js',
        libraryTarget: 'commonjs2'
    },
    externals: {
        'vue': 'var Vue'
    },
    optimization: {
        minimize: true
    },
    resolve: {
        alias: {
            vue$: 'vue/dist/vue.esm-bundler.js',
            '@codemirror/state': path.resolve(__dirname, 'node_modules/@codemirror/state'),
            '@codemirror': path.resolve(__dirname, 'node_modules/@codemirror/'),
        }
    },
    module: {
        rules: [
            {
                test: /\.js$/,
                use: 'babel-loader',
                exclude: /node_modules/
            },
            {
                test: /\.vue$/,
                exclude: /(node_modules|bower_components)/,
                use: 'vue-loader'
            },
            {
                test: /\.css$/,
                use: ['style-loader', 'css-loader']
            },
            {
                test: /\.(png|jpe?g|gif|svg|woff2?|eot|ttf|otf)$/,
                loader: 'file-loader',
                options: {
                    name: '[name].[ext]',
                    outputPath: 'assets/',
                    publicPath: '/assets/'
                }
            }
        ]
    },
    plugins: [
        new VueLoaderPlugin(),
        new webpack.DefinePlugin({
            __VUE_OPTIONS_API__: true,
            __VUE_PROD_DEVTOOLS__: false,
            __BUILD_VERSION__: new Date().getTime(),
        })
    ]
};
