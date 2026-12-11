import { createApp } from 'vue';
import {
  ElDialog,
  ElTable,
  ElTableColumn,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElSelect,
  ElOption,
  ElSwitch,
  ElLoading,
} from 'element-plus';
import 'element-plus/dist/index.css';
import App from './App.vue';
import './style.css';
const app = createApp(App);
for (const component of [
  ElDialog,
  ElTable,
  ElTableColumn,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElSelect,
  ElOption,
  ElSwitch,
])
  app.use(component);
app.use(ElLoading).mount('#app');
