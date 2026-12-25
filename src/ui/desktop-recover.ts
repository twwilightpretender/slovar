import {recoverProfile} from '../core/profile-copy';
import {isStudyStorageKey} from '../core/study-storage';
import {hasRestoredReader} from './reader-storage';

if(import.meta.env.MODE==='desktop')recoverProfile(localStorage,isStudyStorageKey,hasRestoredReader());
