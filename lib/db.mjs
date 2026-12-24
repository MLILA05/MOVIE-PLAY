import {MongoClient} from 'mongodb';
let clientPromise;
export async function db(){if(!process.env.MONGODB_URI)throw new Error('DATABASE_NOT_CONFIGURED');if(!clientPromise){clientPromise=new MongoClient(process.env.MONGODB_URI,{serverSelectionTimeoutMS:5000}).connect().catch(e=>{clientPromise=null;throw e});}return (await clientPromise).db(process.env.MONGODB_DB||'movie_play');}
