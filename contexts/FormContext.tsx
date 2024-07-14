import React, { createContext, useState, useContext } from "react";

export const intitalData = {
  first_name: "",
  middle_name: "",
  last_name: "",
  date_of_birth: "2020-08-14T23:15:00.000Z",
  email: "",
  mobile_number: "",
  policy_number: "",
  adjuster: "",
  risk_type: "",
  island: "",
};
// Create the context
export const FormContext = createContext<any>({
  formData: intitalData,
  updateFormData: () => {},
});

// Export the use of context as a custom hook
//export const useImages = () => useContext(ImageContext);
