import updateManager from './common/updateManager';
import { coupleConfig } from './config/couple';

App({
  onLaunch: function () {
    if (!coupleConfig.cloudMode) return;
    if (!wx.cloud) {
      console.error('当前基础库不支持云开发，请升级到 2.2.3 及以上');
      return;
    }
    wx.cloud.init({
      env: coupleConfig.cloudEnv,
      traceUser: true,
    });
  },
  onShow: function () {
    updateManager();
  },
});
