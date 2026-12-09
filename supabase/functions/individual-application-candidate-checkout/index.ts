import { handleIndividualApplication } from "../individual-application/index.ts";

const candidateOrigin = "https://tateyoko-book-purchase-rc.vercel.app";
Deno.serve(request => handleIndividualApplication(request, candidateOrigin));
