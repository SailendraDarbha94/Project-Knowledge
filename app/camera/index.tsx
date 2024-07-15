import { CameraView, useCameraPermissions } from "expo-camera";
import { useContext, useRef, useState } from "react";
import {
  Button,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { ImageContext } from "@/contexts/ImageContext";
import { useRouter } from "expo-router";
import { manipulateAsync } from "expo-image-manipulator";
export default function HomeScreen() {
  const [cameraReady, setCameraReady] = useState<boolean>(false);
  const cameraRef = useRef<any>(undefined);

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
        compress: 0.3,
        //format: SaveFormat.PNG,
      });
      console.log(compressedImage);
      await addImage(compressedImage);
      router.push("/(auth)");
    }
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
