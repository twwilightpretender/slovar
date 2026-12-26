// Access tokens are independent of record keys. Only token digests and
// encrypted enrolment envelopes are persisted by the operator's relay.
import {createHash,randomBytes} from 'node:crypto';
import {check,atomic} from './relay.mjs';
export const randomToken=()=>randomBytes(32).toString('hex');
export const digest=value=>createHash('sha256').update(value).digest('hex');
const valid=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
export function members(db,now=Date.now){
  db.exec(`CREATE TABLE IF NOT EXISTS members(
    id TEXT PRIMARY KEY,account TEXT,name TEXT,token TEXT UNIQUE,role TEXT,ticket TEXT,expires INTEGER,wrapped TEXT);
    CREATE TABLE IF NOT EXISTS tickets(hash TEXT PRIMARY KEY,account TEXT,role TEXT,expires INTEGER);`);
  const query=sql=>db.prepare(sql);
  const clean=()=>{
    query('DELETE FROM tickets WHERE expires<=?').run(now());
    query("DELETE FROM members WHERE role='pending' AND expires<=?").run(now());
    query("UPDATE members SET wrapped=NULL WHERE expires<=? AND wrapped IS NOT NULL").run(now());
  };
  function ticket(account,role){
    const secret=randomToken(),expires=now()+600000;
    query('INSERT INTO tickets VALUES(?,?,?,?)').run(digest(secret),account,role,expires);
    return {secret,expires};
  }
  const lookup=token=>query("SELECT account,id as device,role FROM members WHERE token=? AND role IN ('owner','member')").get(token);
  const owner=identity=>{check(identity?.role==='owner');return identity;};
  return {
    lookup,
    bootstrap(){
      return atomic(db,()=>{
        clean();
        if(query("SELECT 1 FROM members WHERE role='owner'").get())return;
        query("DELETE FROM tickets WHERE role='owner'").run();
        return ticket(randomToken(),'owner');
      });
    },
    call(route,auth,data){
      return atomic(db,()=>{
        clean();
        const user=lookup(auth);
        if(route==='link'){
          const invitation=query('SELECT * FROM tickets WHERE hash=?').get(auth);
          check(invitation&&valid(data.id)&&valid(data.tokenHash)&&typeof data.name==='string'&&data.name.length>0&&data.name.length<=48&&!/[\x00-\x1f\x7f]/.test(data.name));
          const role=invitation.role==='owner'?'owner':'pending';
          check(!query('SELECT 1 FROM members WHERE token=? OR id=?').get(data.tokenHash,data.id));
          query('INSERT INTO members VALUES(?,?,?,?,?,?,?,NULL)').run(data.id,invitation.account,data.name,data.tokenHash,role,auth,invitation.expires);
          query('DELETE FROM tickets WHERE hash=?').run(auth);
          return {account:invitation.account,role};
        }
        if(route==='identity'){
          const row=query('SELECT account,role,wrapped FROM members WHERE token=?').get(auth);
          check(row);return row;
        }
        if(route==='invite')return ticket(owner(user).account,'guest');
        if(route==='withdraw'){
          const {account}=owner(user);
          check(valid(data.ticket));
          // Never revoke an approved member. An enrolment racing with
          // withdrawal is either prevented here or removed while pending.
          query("DELETE FROM tickets WHERE account=? AND hash=? AND role='guest'").run(account,data.ticket);
          query("DELETE FROM members WHERE account=? AND ticket=? AND role='pending'").run(account,data.ticket);
          return {ok:true};
        }
        if(route==='devices'){
          check(user);
          return query('SELECT id,name,role,ticket,expires FROM members WHERE account=? ORDER BY rowid').all(user.account);
        }
        if(route==='approve'){
          const {account}=owner(user);
          check(valid(data.id)&&valid(data.ticket)&&typeof data.wrapped==='string'&&data.wrapped.length<512);
          check(query("UPDATE members SET role='member',wrapped=? WHERE role='pending' AND account=? AND id=? AND ticket=?").run(data.wrapped,account,data.id,data.ticket).changes===1);
          return {ok:true};
        }
        if(route==='revoke'){
          check(valid(data.id));
          check(query("DELETE FROM members WHERE account=? AND id=? AND role!='owner'").run(owner(user).account,data.id).changes===1);
          return {ok:true};
        }
        if(route==='received'){
          check(user);
          query('UPDATE members SET wrapped=NULL WHERE id=?').run(user.device);
          return {ok:true};
        }
        throw Error('Unsupported request');
      });
    }
  };
}
