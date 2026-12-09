import { handleIndividualApplication } from "../individual-application/index.ts";

const candidateOrigin = "https://tateyoko-book-purchase-rc.vercel.app";
const contractsOrigin = "https://tateyoko-book-purchase-contracts.vercel.app";
Deno.serve(request => handleIndividualApplication(request,
  request.headers.get("X-Tateyoko-Test-Checkout-Origin") === contractsOrigin ? contractsOrigin : candidateOrigin,
));
