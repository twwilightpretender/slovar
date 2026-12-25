import {authenticatedProfileIdentity,flashcardsAvailable} from '../private/profile-storage';

// Private capabilities are loaded before installing the launcher, but after
// evaluating this module. Never turn on the room for an unauthenticated tab.
export function studioEnabled(){
 const mode=import.meta.env?.MODE;
 if(import.meta.env?.VITE_PLATINUM_ROOM==='0')return false;
 if(mode==='private-unified')return !!authenticatedProfileIdentity()&&flashcardsAvailable();
 return mode==='desktop'||mode==='production'||mode==='development';
}
