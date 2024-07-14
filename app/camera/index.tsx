import { CameraView, useCameraPermissions } from "expo-camera";
import { useContext, useRef, useState } from "react";
import {
  Image,
  Platform,
  Button,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { HelloWave } from "@/components/HelloWave";
import ParallaxScrollView from "@/components/ParallaxScrollView";
import { ThemedText } from "@/components/ThemedText";
import { ThemedView } from "@/components/ThemedView";
import { SafeAreaView } from "react-native-safe-area-context";
import { signOut } from "firebase/auth";
import { auth, storage } from "@/firebaseConfig";
import {
  getStorage,
  ref,
  uploadString,
  uploadBytesResumable,
  getDownloadURL,
} from "firebase/storage";
import * as ImagePicker from "expo-image-picker";
import { ImageContext } from "@/contexts/ImageContext";
import { useRouter } from "expo-router";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
export default function HomeScreen() {
  const [image, setImage] = useState<any>(null);
  const [cameraReady, setCameraReady] = useState<boolean>(false);
  const cameraRef = useRef<any>(undefined);
  const [url, setUrl] = useState<any>(null);

  const metadata = {
    contentType: "image/jpeg",
  };

  const uploadImage = async (uri: any) => {
    const res = await fetch(uri);
    const blob = await res.blob();
    const filename = uri.substring(image.lastIndexOf("/") + 1);
    const storageRef = ref(storage, "images/" + filename);
    const uploadTask = uploadBytesResumable(storageRef, blob);

    uploadTask.on(
      "state_changed",
      (snap) => {
        console.log("SOMETHING IS HAPPENING");
      },
      (error) => {
        console.log(error);
      },
      () => {
        getDownloadURL(uploadTask.snapshot.ref).then(async (downloadURL) => {
          setUrl(downloadURL);
          setImage(null);
          console.log("FILE IS AVAILABLE AT", downloadURL);
        });
      }
    );
  };

  const pickImageAsync = async () => {
    let result = await ImagePicker.launchImageLibraryAsync({
      allowsEditing: false,
      quality: 0.1,
    });

    if (!result.canceled) {
      const source = result.assets[0].uri.toString();
      setImage(source);
      uploadImage(source);
    } else {
      alert("You did not select any image.");
    }
  };
  //CAMERA MODULE STUFF

  const { images, addImage } = useContext(ImageContext);
  const router = useRouter();
  const [facing, setFacing] = useState<any>("back");
  const [permission, requestPermission] = useCameraPermissions();
  const takeAPicture = async () => {
    if (cameraRef.current) {
      const photo = await cameraRef.current.takePictureAsync();
      //console.log(images);
      const compressedImage: any = await manipulateAsync(photo.uri, [], {
        compress: 0.4,
        format: SaveFormat.PNG,
      });
      console.log(compressedImage);
      await addImage(compressedImage);
      router.push("/(auth)");
    }

    // if (!result.canceled) {
    //   const source = result.assets[0].uri.toString();
    //   setImage(source);
    //   uploadImage(source);
    // } else {
    //   alert("You did not select any image.");
    // }
  };
  if (!permission) {
    // Camera permissions are still loading.
    return <View />;
  }

  if (!permission.granted) {
    // Camera permissions are not granted yet.
    return (
      <View style={styles.container}>
        <Text style={{ textAlign: "center" }}>
          We need your permission to show the camera
        </Text>
        <Button onPress={requestPermission} title="grant permission" />
      </View>
    );
  }

  function toggleCameraFacing() {
    setFacing((current: any) => (current === "back" ? "front" : "back"));
  }

  return (
    // <SafeAreaView>
    //   <Text className="bg-blue-200 text-2xl text-center">
    //     Hello something World
    //   </Text>
    //   <Button title="pick an image" onPress={pickImageAsync} />

    // </SafeAreaView>
    <CameraView
      ref={cameraRef}
      animateShutter
      onCameraReady={() => setCameraReady(true)}
      style={styles.camera}
      facing={facing}
    >
      <View style={styles.buttonContainer}>
        <TouchableOpacity style={styles.button} onPress={toggleCameraFacing}>
          <Text style={styles.text}>Flip Camera</Text>
        </TouchableOpacity>
        {cameraReady ? (
          <TouchableOpacity style={styles.button} onPress={takeAPicture}>
            <Text style={styles.text}>Take Picture</Text>
          </TouchableOpacity>
        ) : (
          <View className="w-full">
            <Text style={styles.text}>Loading...</Text>
          </View>
        )}
      </View>
    </CameraView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
  },
  camera: {
    flex: 1,
  },
  buttonContainer: {
    flex: 1,
    flexDirection: "row",
    backgroundColor: "transparent",
    margin: 64,
  },
  button: {
    flex: 1,
    alignSelf: "flex-end",
    alignItems: "center",
  },
  text: {
    fontSize: 24,
    fontWeight: "bold",
    color: "white",
  },
});
