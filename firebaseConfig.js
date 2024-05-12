import { initializeApp } from "firebase/app";
// import * as firebase from "firebase";
// Optionally import the services that you want to use
import { initializeAuth, getReactNativePersistence } from 'firebase/auth';
import ReactNativeAsyncStorage from '@react-native-async-storage/async-storage';
import { getDatabase, ref } from "firebase/database";
// import {...} from "firebase/firestore";
// import {...} from "firebase/functions";
import { getStorage } from "firebase/storage";

// Initialize Firebase
const firebaseConfig = {
  apiKey: "AIzaSyAs-8OrQiySWTVRcY3K_AHXR6akiUn53M8",
  authDomain: "project-scr.firebaseapp.com",
  databaseURL:
    "https://project-scr-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "project-scr",
  storageBucket: "project-scr.appspot.com",
  messagingSenderId: "1054253007431",
  appId: "1:1054253007431:web:5c08268c5d6d18078aa762",
};

// if (!firebase.apps.length) {
//   firebase.initializeApp(firebaseConfig);
// }

const app = initializeApp(firebaseConfig);
// For more information on how to access Firebase in your project,
// see the Firebase documentation: https://firebase.google.com/docs/web/setup#access-firebase

// export { firebase };
// const database = getDatabase(app)
export const db = getDatabase(app)
export const auth = initializeAuth(app, {
  persistence: getReactNativePersistence(ReactNativeAsyncStorage)
});
export const storage = getStorage(app)