import {randomBytes,scrypt as derive,timingSafeEqual,createHash} from 'node:crypto';
function scrypt(password:string,salt:string):Promise<Buffer>{return new Promise((resolve,reject)=>derive(password,salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024},(error,key)=>error?reject(error):resolve(key)));}
export async function hashPassword(password:string){if(password.length<12||password.length>128)throw new Error('Password length invalid');const salt=randomBytes(16).toString('hex');return 'scrypt:'+salt+':'+(await scrypt(password,salt)).toString('hex');}
export async function verifyPassword(password:string,encoded:string){const [,salt,hash]=encoded.split(':');if(!salt||!hash)return false;const actual=await scrypt(password,salt),expected=Buffer.from(hash,'hex');return actual.length===expected.length&&timingSafeEqual(actual,expected);}
export function tokenHash(token:string){return createHash('sha256').update(token).digest('hex');}
