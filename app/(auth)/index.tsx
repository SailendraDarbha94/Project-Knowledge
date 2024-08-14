import Ionicons from "@expo/vector-icons/Ionicons";
import {
  StyleSheet,
  Image,
  Text,
  View,
  TextInput,
  TouchableOpacity,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { manipulateAsync } from "expo-image-manipulator";
import ParallaxScrollView from "@/components/ParallaxScrollView";
import { ThemedText } from "@/components/ThemedText";
import { useContext, useState } from "react";
import { ImageContext } from "@/contexts/ImageContext";
import { useRouter } from "expo-router";
import { child, ref as DbRef, push, update } from "firebase/database";
import DatePicker from "@/components/DatePicker";
import { getDownloadURL, ref, uploadBytesResumable } from "firebase/storage";
import { db, storage } from "@/firebaseConfig";

export default function TabTwoScreen() {
  const { images, addImage, setNewImages } = useContext(ImageContext);
  const router = useRouter();
  //OTHER HOOKS
  const [loading, setLoading] = useState<boolean>(false);
  const [email, setEmail] = useState<string>("");
  const [firstName, setFirstName] = useState<string>("");
  const [middleName, setMiddleName] = useState<string>("");
  const [lastName, setLastName] = useState<string>("");
  const [dob, setDob] = useState<any>("2000-08-14T23:15:00.000Z");
  const [phone, setPhone] = useState<string>("");
  const [policyNumber, setPolicyNumber] = useState<string>("");
  const [adjuster, setAdjuster] = useState<string>("");
  const [riskType, setRiskType] = useState<null | string>(null);
  const [riskLocation, setRiskLocation] = useState<string>("");
  const [island, setIsland] = useState<null | string>(null);

  const [resetShow, setResetShow] = useState<boolean>(false);

  const [height, setHeight] = useState<string>("h-12");
  const [islandHeight, setIslandHeight] = useState<string>("h-12");

  const uploadImage = async (uri: any) => {
    const res = await fetch(uri);
    const blob = await res.blob();
    //const filename = uri.substring(image.lastIndexOf("/") + 1);
    const timeStamp = new Date();
    const filename = lastName + policyNumber + "___" + timeStamp.getTime();
    const storageRef = ref(storage, "images/" + filename);
    const uploadTask = uploadBytesResumable(storageRef, blob);

    uploadTask.on(
      "state_changed",
      (snap) => {
        console.log("UPLOAD TASK IS RUNNING");
      },
      (error) => {
        console.log(error);
      },
      () => {
        getDownloadURL(uploadTask.snapshot.ref).then(async (downloadURL) => {
          console.log("FILE IS UPLOADED AT", downloadURL);
        });
      }
    );
    const path = "images/" + filename;
    return path;
  };

  const submitData = async () => {
    setLoading(true);
    let dataObj: any = {
      insurer: "GGI",
      country: "Grenada",
      event: "Hurricane Beryl",
      date_and_time: new Date(1719811800000),
      images: [],
    };
    if (!firstName || !lastName || !dob || !phone) {
      alert("Please enter the mandatory form details");
    } else {
      for (let i = 0; i < images.length; i++) {
        console.log(images[i].uri);
        const path = await uploadImage(images[i].uri);
        dataObj.images = [...dataObj.images, path];
      }

      dataObj = {
        ...dataObj,
        first_name: firstName,
        middle_name: middleName,
        last_name: lastName,
        date_of_birth: dob,
        mobile_number: phone,
        policy_number: policyNumber,
        adjuster: adjuster,
        risk_type: riskType,
        risk_location: riskLocation,
        island: island,
      };
      console.log("DATAOBJ_________", dataObj);
      const newKey = push(child(DbRef(db), "claims")).key;
      try {
        const updates: any = {};
        updates["/claims/" + newKey] = dataObj;
        await update(DbRef(db), updates);
        setLoading(false);
        setFirstName("");
        setMiddleName("");
        setLastName("");
        setEmail("");
        setDob("2000-08-14T23:15:00.000Z");
        setPhone("");
        setPolicyNumber("");
        setAdjuster("");
        setRiskType("");
        setRiskLocation("");
        setIsland("");
        setResetShow(true);
      } catch (err) {
        console.log(JSON.stringify(err));
        setLoading(false);
        setFirstName("");
        setMiddleName("");
        setLastName("");
        setDob("2000-08-14T23:15:00.000Z");
        setEmail("");
        setPhone("");
        setPolicyNumber("");
        setAdjuster("");
        setRiskType("");
        setRiskLocation("");
        setIsland("");
      }
    }
  };

  const setHeightFunc = () => {
    if (height === "h-14") {
      setHeight("h-80");
    } else {
      setHeight("h-14");
    }
  };

  const setIslandHeightFunc = () => {
    if (islandHeight === "h-14") {
      setIslandHeight("h-72");
    } else {
      setIslandHeight("h-14");
    }
  };

  const pickImageAsync = async () => {
    let result = await ImagePicker.launchImageLibraryAsync({
      allowsEditing: false,
      quality: 0.1,
    });

    if (!result.canceled) {
      //const uri = result.assets[0].uri.toString();
      const photo = result.assets[0];
      const compressedImage: any = await manipulateAsync(photo.uri, [], {
        compress: 0.3,
        //format: SaveFormat.PNG,
      });
      await addImage(compressedImage);
    } else {
      alert("You did not select any image.");
    }
  };

  // const deleteImage = async (params: string) => {
  //   console.log(params);
  //   let freshImages = images;
  //   const index = freshImages.findIndex((image: any) => image.uri === params);
  //   if (index !== -1) {
  //     freshImages.splice(index, 1);
  //     console.log("Image deleted successfully");
  //     console.log("Updated images array:", images);
  //     await setNewImages(freshImages);
  //   } else {
  //     console.log("Image not found:", params);
  //   }
  // };

  return (
    <ParallaxScrollView
      headerBackgroundColor={{ light: "#D0D0D0", dark: "#353636" }}
      headerImage={
        <Ionicons size={310} name="code-slash" style={styles.headerImage} />
      }
    >
      {/* <ThemedView style={styles.titleContainer}>
        <ThemedText type="title"></ThemedText>
      </ThemedView> */}
      <ThemedText type="defaultSemiBold" className="text-center">
        Claims Adjusting & Reporting System
      </ThemedText>
      {/* <ThemedText type="defaultSemiBold" className="pl-3">
        Insurer : GGI
      </ThemedText>
      <ThemedText type="defaultSemiBold" className="pl-3">
        Country : Grenada
      </ThemedText>
      <ThemedText type="defaultSemiBold" className="pl-3">
        Event : Hurricane Beryl
      </ThemedText> */}
      <View className="">
        <Text className="font-semibold text-md">Insurer</Text>
        <TextInput
          editable={false}
          selectTextOnFocus={false}
          className="text-lg h-12 p-2 bg-slate-200 text-black rounded-b-xl rounded-tr-xl"
          placeholder=""
          autoCapitalize="none"
          placeholderTextColor="black"
          value="GGI"
        />
      </View>
      <View className="">
        <Text className="font-semibold text-md dark:text-white">Country</Text>
        <TextInput
          editable={false}
          selectTextOnFocus={false}
          className="text-lg h-12 bg-slate-200 text-black rounded-b-xl rounded-tr-xl p-2"
          placeholder=""
          autoCapitalize="none"
          placeholderTextColor="black"
          value="Grenada"
        />
      </View>
      <View className="">
        <Text className="font-semibold text-md">Event</Text>
        <TextInput
          editable={false}
          selectTextOnFocus={false}
          className="text-lg h-12 bg-slate-200 text-black  rounded-b-xl rounded-tr-xl p-2 "
          placeholder=""
          autoCapitalize="none"
          placeholderTextColor="black"
          value="Hurricane Beryl"
        />
      </View>
      <View className="">
        <Text className="font-semibold text-md">Date & Time</Text>
        <TextInput
          editable={false}
          selectTextOnFocus={false}
          className="text-lg h-12 bg-slate-200 text-black  rounded-b-xl rounded-tr-xl p-2 "
          placeholder=""
          autoCapitalize="none"
          placeholderTextColor="black"
          value="1st July 2024 11 AM"
        />
      </View>
      <View className="w-full">
        <View>
          <View className="w-full flex-row justify-between">
            <TouchableOpacity
              onPress={() => router.push("/camera")}
              className="bg-yellow-300 border-2 border-black text-black w-[48%] h-10 items-center justify-center rounded-md"
            >
              <Text className="text-md font-bold">Take a Picture</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={pickImageAsync}
              className="bg-yellow-300 border-2 border-black text-black w-[48%] h-10 items-center justify-center rounded-md"
            >
              <Text className="text-md text-center font-bold">
                Choose from Phone
              </Text>
            </TouchableOpacity>
          </View>
          <View className="flex flex-row flex-wrap justify-around">
            {images && images.length ? (
              images.map((image: any) => {
                return (
                  <View
                    key={image.uri}
                    className="w-[48%] h-44 my-1 border-2 border-black rounded-xl"
                  >
                    <View className="h-6/6">
                      <Image
                        src={image.uri}
                        className="w-full h-full rounded-t-xl"
                      />
                    </View>
                    {/* <View className="h-1/6">
                    <TouchableOpacity className="h-full w-full bg-yellow-300 rounded-b-xl" onPress={() => deleteImage(image.uri)}>
                      <Text className="text-xl font-bold text-center text-red-500">
                        Delete
                      </Text>
                    </TouchableOpacity>
                  </View> */}
                  </View>
                );
              })
            ) : (
              <View className="w-full pt-6">
                <Text className="text-lg text-center dark:text-white">Images to view</Text>
              </View>
            )}
          </View>
        </View>
        {/* <Button
          title="Reset Images"
          color="red"
          onPress={() => setNewImages()}
        /> */}
      </View>
      <View>
        <Text className="font-semibold text-md dark:text-white">Last Name<Text className="font-semibold text-xl h-2 align-text-bottom text-red-500">*</Text></Text>
        <TextInput
          className="text-lg h-12 bg-blue-100 text-black p-2 rounded-b-xl rounded-tr-xl "
          placeholder=""
          autoCapitalize="none"
          placeholderTextColor="black"
          value={lastName}
          onChangeText={setLastName}
        />
      </View>
      <View>
        <Text className="font-semibold text-md dark:text-white">First Name<Text className="font-semibold text-xl h-2 align-text-bottom text-red-500">*</Text></Text>

        <TextInput
          className="text-lg h-12 bg-blue-100 text-black  p-2 rounded-b-xl rounded-tr-xl"
          placeholder=""
          autoCapitalize="none"
          placeholderTextColor="black"
          value={firstName}
          onChangeText={setFirstName}
        />
      </View>
      <View>
        <Text className="font-semibold text-md dark:text-white">Middle Name</Text>
        <TextInput
          className="text-lg h-12 bg-blue-100 text-black p-2 rounded-b-xl rounded-tr-xl"
          placeholder=""
          autoCapitalize="none"
          placeholderTextColor="black"
          value={middleName}
          onChangeText={setMiddleName}
        />
      </View>
      <View>
        <Text className="font-semibold text-md dark:text-white">Date of Birth<Text className="font-semibold text-xl h-2 align-text-bottom text-red-500">*</Text></Text>
        {dob === "2000-08-14T23:15:00.000Z" ? (
          <View className="w-full flex flex-row justify-between h-12 text-black py-2 rounded-b-xl rounded-tr-xl">
            <View className="w-3/5 justify-center items-start">
              <Text className="text-md font-semibold dark:text-white">Select a Date</Text>
            </View>
            <View className="w-2/5 justify-center items-end">
              <DatePicker
                handleDateChange={(e: any) => {
                  setDob(e);
                }}
              />
            </View>
          </View>
        ) : (
          <View className="w-full flex flex-row justify-between h-12 text-black py-2 rounded-b-xl rounded-tr-xl">
            <View className="w-3/5 justify-center items-start">
              {/* <Text className="text-lg">{new Date(dob).toDateString()}</Text> */}
              <Text className="text-md font-semibold dark:text-white">Selected Date:</Text>
            </View>
            <View className="w-2/5 justify-center items-end">
              <DatePicker
                handleDateChange={(e: any) => {
                  setDob(e);
                }}
              />
            </View>
          </View>
        )}
      </View>
      <View>
        <Text className="font-semibold text-md dark:text-white">Mobile Number<Text className="font-semibold text-xl h-2 align-text-bottom text-red-500">*</Text></Text>
        <TextInput
          className="text-lg h-12 bg-blue-100 text-black rounded-b-xl rounded-tr-xl p-2"
          placeholder=""
          autoCapitalize="none"
          value={phone}
          placeholderTextColor="black"
          onChangeText={setPhone}
        />
      </View>
      <View>
        <Text className="font-semibold text-md dark:text-white">Email Address</Text>
        <TextInput
          className="text-lg h-12 bg-blue-100 text-black p-2 rounded-b-xl rounded-tr-xl"
          placeholder=""
          autoCapitalize="none"
          placeholderTextColor="black"
          value={email}
          onChangeText={setEmail}
        />
      </View>
      <View className="">
        <Text className="font-semibold text-md dark:text-white">Policy Number</Text>
        <TextInput
          className="text-lg h-12 bg-blue-100 text-black rounded-b-xl rounded-tr-xl p-2"
          placeholder=""
          autoCapitalize="none"
          placeholderTextColor="black"
          value={policyNumber}
          onChangeText={setPolicyNumber}
        />
      </View>
      <View>
        <Text className="font-semibold text-md dark:text-white">Adjuster</Text>
        <TextInput
          className="text-lg h-12 bg-blue-100 text-black rounded-b-xl rounded-tr-xl p-2"
          placeholder=""
          autoCapitalize="none"
          placeholderTextColor="black"
          value={adjuster}
          onChangeText={setAdjuster}
        />
      </View>
      <View>
        <Text className="font-semibold text-md dark:text-white">Type of Risk</Text>
        <View className={`${height} overflow-hidden `}>
          {riskType ? (
            <TouchableOpacity
              className={`bg-slate-200 transition-all h-12 rounded-b-xl rounded-tr-xl flex justify-center`}
              onPress={() => {
                setRiskType(null), setHeightFunc();
              }}
            >
              <Text className="text-lg px-2 text-center">{riskType}</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              className={`bg-blue-100 transition-all h-12 rounded-xl flex justify-center`}
              onPress={setHeightFunc}
            >
              <Text className="text-lg px-2 text-center">
                ---------------------
              </Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            className="h-12 mt-2 border-2 border-black-200 rounded-lg p-2"
            onPress={() => {
              setRiskType("HOUSE"), setHeightFunc();
            }}
          >
            <Text className="text-lg text-center text-black">House</Text>
          </TouchableOpacity>
          <TouchableOpacity
            className="h-12 mt-1 border-2 border-black-200 rounded-lg p-2"
            onPress={() => {
              setRiskType("BUILDING"), setHeightFunc();
            }}
          >
            <Text className="text-lg text-center text-black">
              Non-Residential
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            className="h-12 mt-1 border-2 border-black-200 rounded-lg p-2"
            onPress={() => {
              setRiskType("VEHICLE"), setHeightFunc();
            }}
          >
            <Text className="text-lg text-center text-black">Vehicle</Text>
          </TouchableOpacity>
          <TouchableOpacity
            className="h-12 mt-1 border-2 border-black-200 rounded-lg p-2"
            onPress={() => {
              setRiskType("BOAT"), setHeightFunc();
            }}
          >
            <Text className="text-lg text-center text-black">Boat</Text>
          </TouchableOpacity>
          <TouchableOpacity
            className="h-12 mt-1 border-2 border-black-200 rounded-lg p-2"
            onPress={() => {
              setRiskType("OTHER"), setHeightFunc();
            }}
          >
            <Text className="text-lg text-center text-black">Other</Text>
          </TouchableOpacity>
        </View>
      </View>
      <View>
        <Text className="font-semibold text-md dark:text-white">Island</Text>
        <View className={`${islandHeight} overflow-hidden`}>
          {island ? (
            <TouchableOpacity
              className={`bg-slate-200 transition-all h-12 rounded-b-xl rounded-tr-xl flex justify-center`}
              onPress={() => {
                setIsland(null), setIslandHeightFunc();
              }}
            >
              <Text className="text-lg px-2 text-center">{island}</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              className={`bg-blue-100 transition-all h-12 rounded-xl flex justify-center`}
              onPress={setIslandHeightFunc}
            >
              <Text className="text-lg px-2 text-center">
                ---------------------
              </Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            className="h-12 mt-2 border-2 border-black-200 rounded-lg p-2"
            onPress={() => {
              setIsland("GRENADA"), setIslandHeightFunc();
            }}
          >
            <Text className="text-lg text-center text-black">Grenada</Text>
          </TouchableOpacity>
          <TouchableOpacity
            className="h-12 mt-1 border-2 border-black-200 rounded-lg p-2"
            onPress={() => {
              setIsland("CARRIACOU"), setIslandHeightFunc();
            }}
          >
            <Text className="text-lg text-center text-black">Carriacou</Text>
          </TouchableOpacity>
          <TouchableOpacity
            className="h-12 mt-1 border-2 border-black-200 rounded-lg p-2"
            onPress={() => {
              setIsland("PETITE_MARTINIQUE"), setIslandHeightFunc();
            }}
          >
            <Text className="text-lg text-center text-black">
              Petite Martinique
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            className="h-12 mt-1 border-2 border-black-200 rounded-lg p-2"
            onPress={() => {
              setIsland("OTHER"), setIslandHeightFunc();
            }}
          >
            <Text className="text-lg text-center text-black">Other</Text>
          </TouchableOpacity>
        </View>
      </View>
      <View>
        <Text className="font-semibold text-md dark:text-white">Location of Risk</Text>
        <TextInput
          className="text-lg h-24 bg-blue-100 text-black p-2 rounded-b-xl rounded-tr-xl"
          placeholder=""
          multiline={true}
          numberOfLines={3}
          autoCapitalize="none"
          placeholderTextColor="black"
          value={riskLocation}
          onChangeText={setRiskLocation}
        />
      </View>
      <TouchableOpacity
        className="h-12 my-10 flex justify-center w-full bg-sky-700 rounded-xl"
        onPress={submitData}
      >
        {loading ? (
          <Text className="text-xl font-bold text-center text-white">
            Uploading...
          </Text>
        ) : (
          <Text className="text-xl font-bold text-center text-white">
            Submit
          </Text>
        )}
      </TouchableOpacity>
      <View className="mt-10">
        <TouchableOpacity onPress={() => router.push("/disclaimer/home")}>
          <Text className="text-center text-blue-600 font-bold">
            Copyright @eBiz Ltd 2024
          </Text>
        </TouchableOpacity>
      </View>
    </ParallaxScrollView>
  );
}

const styles = StyleSheet.create({
  headerImage: {
    color: "#808080",
    bottom: -90,
    left: -35,
    position: "absolute",
  },
  titleContainer: {
    flexDirection: "row",
    gap: 8,
  },
  androidDateTime: {
    flexDirection: "row",
    justifyContent: "space-around",
  },
  container: {
    flex: 1,
    justifyContent: "center",
  },
  camera: {
    flex: 1,
  },
  cameraNone: {
    display: "none",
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
