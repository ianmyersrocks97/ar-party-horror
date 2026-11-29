'use strict';
// Experimental in-memory projection patch; canonical source remains frozen for Sol.
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const patch=JSON.parse(fs.readFileSync(path.join(__dirname,'privacy-patch.json'),'utf8'));
const target=path.resolve(__dirname,'../../../..',patch.path);
const original=Module._extensions['.js'];
Module._extensions['.js']=function(module,filename){
  if(path.resolve(filename)!==target)return original(module,filename);
  const raw=fs.readFileSync(filename,'utf8');
  if(raw.split(patch.old).length!==2)throw Error('Frozen source mismatch in privacy experiment');
  module._compile(raw.replace(patch.old,patch.new),filename);
};
