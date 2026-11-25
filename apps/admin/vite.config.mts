import {defineConfig} from 'vite';
export default defineConfig({root:'apps/admin',server:{host:'127.0.0.1',port:5173,strictPort:true,proxy:{'/staff':{target:'http://127.0.0.1:3000',changeOrigin:false},'/health':{target:'http://127.0.0.1:3000',changeOrigin:false}}},build:{outDir:'../../dist/admin',emptyOutDir:true}});
