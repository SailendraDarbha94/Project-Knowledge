import { Image, StyleSheet, Platform, Text, Button } from "react-native";

import { HelloWave } from "@/components/HelloWave";
import ParallaxScrollView from "@/components/ParallaxScrollView";
import { ThemedText } from "@/components/ThemedText";
import { ThemedView } from "@/components/ThemedView";
import { SafeAreaView } from "react-native-safe-area-context";
import { signOut } from "firebase/auth";
import { auth, storage } from "@/firebaseConfig";
import { getStorage, ref,uploadString, uploadBytesResumable, getDownloadURL } from "firebase/storage";

import { useRouter } from "expo-router";
import * as ImagePicker from 'expo-image-picker';
import { useState } from "react";
export default function HomeScreen() {
  const [uploading, setUploading] = useState<any>(null);
  const [image, setImage] = useState<any>(null);
  const [uri, setUri] = useState<any>(null);
  const[url, setUrl] = useState<any>(null);
  const metadata = {
    contentType: 'image/jpeg'
  };
  
  const uploadImage = async (uri:any) => {
    const res = await fetch(uri);
    const blob = await res.blob();
    const filename = image.uri.substring(image.uri.lastIndexOf('/')+1)
    const storageRef = ref(storage, 'images/' + new Date().getTime())
    const uploadTask = uploadBytesResumable(storageRef, blob)

    uploadTask.on("state_changed", (snap) => {
      console.log("SOMETHING IS HAPPENING")
    },
    (error) => {
      console.log(error)
    },
    () => {
      getDownloadURL(uploadTask.snapshot.ref).then(async (downloadURL) => {
        setUrl(downloadURL)
        setImage(null)
        console.log("FILE IS AVAILABLE AT", downloadURL)
      })
    }
    )  
  }

  const pickImageAsync = async () => {
    let result = await ImagePicker.launchImageLibraryAsync({
      allowsEditing: false,
      quality: 1,
    });

    if (!result.canceled) {
      const source = {uri: result.assets[0].uri.toString()}
      setImage(source)
      uploadImage(source.uri)
    } else {
      alert('You did not select any image.');
    }
  };

  return (
    <SafeAreaView>
      <Text className="bg-blue-200 text-2xl text-center">
        Hello something World
      </Text>
      <Button title="pick an image" onPress={pickImageAsync} />
    </SafeAreaView>
  );
}
