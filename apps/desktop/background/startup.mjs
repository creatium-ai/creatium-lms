export function startupControl(app, platform, executable) {
  const supported = ['win32', 'darwin'].includes(platform);
  const options =
    platform === 'win32'
      ? {
          name: 'Your LMS',
          path: executable,
          args: app.isPackaged ? ['--background'] : [app.getAppPath(), '--background'],
        }
      : {};
  const read = () => supported && app.getLoginItemSettings(options).openAtLogin;
  return {
    supported,
    read,
    set(value) {
      if (typeof value !== 'boolean' || !supported) {
        throw new Error('Unsupported login setting');
      }
      app.setLoginItemSettings({ ...options, openAtLogin: value });
      if (read() !== value) {
        throw new Error('Login setting did not change');
      }
    },
  };
}
