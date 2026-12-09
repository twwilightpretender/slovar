import {initializeProfile,activateProfile,preferenceGet,isProfileOwner} from './profile-storage';
await initializeProfile();
const {configureInterface}=await import('../ui/interface-mode');configureInterface();
document.documentElement.dataset.theme=preferenceGet('theme')||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');
await import('../main');
activateProfile();

if(isProfileOwner()){const {attachAdmin}=await import('./admin');attachAdmin();}
