import os from 'node:os';
import {baseline,syntheticWorker} from './synthetic-worker.mjs';
import {syntheticBenchmark} from './perf-cache-check.js';
const useBaseline=process.argv.includes('--baseline');
const revision=process.argv.find(arg=>arg.startsWith('--revision='))?.slice('--revision='.length);
const sizes=process.argv.includes('--large')?[163840]:undefined;
const {call}=await syntheticWorker(useBaseline,revision);
console.log(JSON.stringify(await syntheticBenchmark(call,false,{
 worker:revision??(useBaseline?baseline:'worktree'),runtime:process.version,v8:process.versions.v8,os:os.platform(),release:os.release(),arch:os.arch(),cpu:os.cpus()[0].model,
 mode:'Node in-process production worker handler',warmCache:'unavailable: no IndexedDB',workerHeap:'unavailable: no worker performance.memory'
},sizes)));
