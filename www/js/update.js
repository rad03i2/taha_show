import { BUILD } from './version.js';
export const currentBuild = () => BUILD;
export const checkUpdate = async () => null;
export const silentCheck = checkUpdate;
export const downloadAndInstall = checkUpdate;
export const install = checkUpdate;
