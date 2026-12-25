// Change only icon groups and version metadata of an unsigned official runtime.
// The packer verifies the runtime archive against its SHA-256 pin before this step.
import {readFileSync,writeFileSync} from 'node:fs';
import {strict as assert} from 'node:assert';
import {NtExecutable,NtExecutableResource,Resource,Data} from 'resedit';

const [path,icon,version]=process.argv.slice(2);
const exe=NtExecutable.from(readFileSync(path));
const res=NtExecutableResource.from(exe);
const groups=Resource.IconGroupEntry.fromEntries(res.entries);
assert.equal(groups.length,1);
const [group]=groups;
const icons=Data.IconFile.from(readFileSync(icon)).icons.map(x=>x.data);
Resource.IconGroupEntry.replaceIconsForResource(res.entries,group.id,group.lang,icons);
const [v]=Resource.VersionInfo.fromEntries(res.entries);
v.setProductVersion(version+'.0');
v.setFileVersion(version+'.0');
for(const lang of v.getAvailableLanguages()){
  v.setStringValues(lang,{
    FileDescription:'Platinum Dict',
    ProductName:'Platinum Dict',
    CompanyName:'Platinum Dict',
    InternalName:'Platinum Dict.exe',
    OriginalFilename:'Platinum Dict.exe',
    FileVersion:version,
    ProductVersion:version,
  });
}
v.outputToResourceEntries(res.entries);
res.outputResource(exe);
writeFileSync(path,Buffer.from(exe.generate()));
