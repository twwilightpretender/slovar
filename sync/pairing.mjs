// Invitations are text, never clickable URLs. Only pass the PL5 component to
// enrolment. An embedded address is a suggestion, not permission to contact it.
const owner=/^PL5-[a-f0-9]{64}$/;
const guest=/^PL5-[a-f0-9]{64}-[a-f0-9]{64}$/;
export function httpsAddress(value){
  if(typeof value!=='string'||value.length>270||!value.startsWith('https://'))return false;
  try{return new URL(value).origin===value;}catch{return false;}
}
export function readInvitation(value){
  if(typeof value!=='string'||value.length>450)return null;
  const [code,endpoint,...extra]=value.trim().split('|');
  if(extra.length)return null;
  if(endpoint===undefined&&owner.test(code))return {code,owner:true};
  if(!guest.test(code)||endpoint!==undefined&&!httpsAddress(endpoint))return null;
  return {code,owner:false,endpoint:endpoint||''};
}
export function invitationText(code,endpoint){
  if(!guest.test(code))throw Error('Missing guest invitation');
  return httpsAddress(endpoint)?code+'|'+endpoint:code;
}
// Plain display text for the user's own terminal. No executable process,
// SSH credentials, host or login are supplied by an invitation.
export function tunnelCommand(login,address,remotePort,localPort=50431){
  const validPort=p=>Number.isInteger(p)&&p>=1024&&p<=65535;
  if(!validPort(remotePort)||!validPort(localPort)||typeof login!=='string'||
    !/^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,62}$/.test(login)||typeof address!=='string'||address.length>253||
    !address.split('.').every(part=>/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/.test(part)))return null;
  return 'ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:'+localPort+':127.0.0.1:'+remotePort+' '+login+'@'+address;
}
