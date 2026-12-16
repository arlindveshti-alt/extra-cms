import {createClient} from "npm:@supabase/supabase-js@2";
import {createPasswordHandler} from "./handler.mjs";

const url = Deno.env.get("SUPABASE_URL") ?? "";
const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const options = {auth:{persistSession:false,autoRefreshToken:false}};
const verifier = createClient(url,anon,options);
const admin = createClient(url,service,options);
Deno.serve(createPasswordHandler(verifier,admin));
