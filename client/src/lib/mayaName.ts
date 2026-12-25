import { createContext, useContext } from "react";

/** The name the user gave their companion. */
export const MayaNameContext = createContext("Maya");
export const useMayaName = () => useContext(MayaNameContext);
