import {api} from './api.mjs';
export async function route(files,request){
 const path=new URL(request.url).pathname;
 if(path.startsWith('/api/'))return api(request);
 const key=path==='/'?'/index.html':path;
 if(!Object.hasOwn(files,key))return new Response('Not found',{status:404});
 return new Response(files[key],{headers:{'Content-Type':(key.endsWith('.css')?'text/css':key.endsWith('.js')?'text/javascript':'text/html')+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; connect-src 'self' https://api.india.delta.exchange; script-src 'self'; style-src 'self' 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"}});
}
