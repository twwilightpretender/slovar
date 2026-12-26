import {recoverProfile} from '../core/profile-copy';
import {isStudyStorageKey} from '../core/study-storage';
import {recoverSync} from '../core/sync-journal';
import {hasRestoredReader,readerStorage} from './reader-storage';
import {notesCommitted,forgetNoteReceipt} from './reader-research-store';

if(import.meta.env.MODE==='desktop')recoverProfile(localStorage,isStudyStorageKey,hasRestoredReader());

if(import.meta.env.MODE==='desktop'&&import.meta.env.VITE_PLATINUM_BETA==='1'){
 const recovery=recoverSync(localStorage,readerStorage,isStudyStorageKey,notesCommitted);
 if(recovery){await recovery;await forgetNoteReceipt();}
}
