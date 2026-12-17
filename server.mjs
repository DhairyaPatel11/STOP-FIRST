import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {route} from './routes.mjs';
const files=Object.fromEntries(['index.html','style.css','client.js'].map(n=>['/'+n,readFileSync(new URL(n,import.meta.url),'utf8')]));
createServer(async(req,res)=>{
 try{
  const method=req.method,body=['GET','HEAD'].includes(method)?undefined:req;
  const out=await route(files,new Request('http://localhost'+req.url,{method,headers:req.headers,body,duplex:'half'}));
  res.writeHead(out.status,Object.fromEntries(out.headers));res.end(Buffer.from(await out.arrayBuffer()));
 }catch{res.writeHead(400);res.end('Invalid request')}
}).listen(Number(process.env.PORT||3000),'0.0.0.0',()=>console.log('STOP-FIRST ready'));
