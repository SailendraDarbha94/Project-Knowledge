import React, { createContext, useState, useContext } from 'react';

// Create the context
export const ImageContext = createContext<any>([]);

// Export the use of context as a custom hook
export const useImages = () => useContext(ImageContext);