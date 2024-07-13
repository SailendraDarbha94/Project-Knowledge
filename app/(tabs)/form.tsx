import Ionicons from "@expo/vector-icons/Ionicons";
import {
  StyleSheet,
  Image,
  Platform,
  Text,
  View,
  TextInput,
  Button,
  TouchableOpacity,
  TouchableHighlight,
  Pressable,
} from "react-native";

import { Collapsible } from "@/components/Collapsible";
import { ExternalLink } from "@/components/ExternalLink";
import ParallaxScrollView from "@/components/ParallaxScrollView";
import { ThemedText } from "@/components/ThemedText";
import { ThemedView } from "@/components/ThemedView";
import { useContext, useState } from "react";
import { ImageContext } from "@/contexts/ImageContext";
import { useRouter } from "expo-router";
import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import DatePicker from "@/components/DatePicker";
export default function TabTwoScreen() {
  const { images, addImage } = useContext(ImageContext);
  const router = useRouter();
  const [show, setShow] = useState<boolean>(true);
  const [email, setEmail] = useState<string>("");
  const [firstName, setFirstName] = useState<string>("");
  const [middleName, setMiddleName] = useState<string>("");
  const [lastName, setLastName] = useState<string>("");
  const [dob, setDob] = useState<any>(new Date());
  const [phone, setPhone] = useState<string>("");
  const [policyNumber, setPolicyNumber] = useState<string>("");
  const [adjuster, setAdjuster] = useState<string>("");
  const [riskType, setRiskType] = useState<null | string>(null);
  const [height, setHeight] = useState<string>("h-12");
  const [island, setIsland] = useState<null | string>(null);
  const [islandHeight, setIslandHeight] = useState<string>("h-12");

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

  return (
    <ParallaxScrollView
      headerBackgroundColor={{ light: "#D0D0D0", dark: "#353636" }}
      headerImage={
        <Ionicons size={310} name="code-slash" style={styles.headerImage} />
      }
    >
      <ThemedView style={styles.titleContainer}>
        <ThemedText type="title">CARS Form</ThemedText>
      </ThemedView>
      <ThemedText>This is the form.</ThemedText>
      <View>
        <TextInput
          className="text-lg h-12 bg-blue-100 text-black  m-2 p-2 rounded-xl "
          placeholder="First Name"
          autoCapitalize="none"
          placeholderTextColor="black"
          value={firstName}
          onChangeText={setFirstName}
        />
        <TextInput
          className="text-lg h-12 bg-blue-100 text-black  m-2 p-2 rounded-xl "
          placeholder="Middle Name"
          autoCapitalize="none"
          placeholderTextColor="black"
          value={middleName}
          onChangeText={setMiddleName}
        />
        <TextInput
          className="text-lg h-12 bg-blue-100 text-black  m-2 p-2 rounded-xl "
          placeholder="Last Name"
          autoCapitalize="none"
          placeholderTextColor="black"
          value={lastName}
          onChangeText={setLastName}
        />
        <DatePicker handleDateChange={setDob} />
        {/* <DatePicker date={dob} onDateChange={setDob} /> */}
        {/* <View>
          <Button title="Open" onPress={() => setOpen(true)} />
          <DatePicker
            modal
            open={open}
            date={date}
            onConfirm={(date) => {
              setOpen(false);
              setDate(date);
            }}
            onCancel={() => {
              setOpen(false);
            }}
          />
        </View> */}

        <TextInput
          className="text-lg h-12 bg-blue-100 text-black  m-2 p-2 rounded-xl "
          placeholder="E-Mail Address"
          autoCapitalize="none"
          value={email}
          placeholderTextColor="black"
          onChangeText={setEmail}
        />
        <View className={`${height} w-[95%] mt-2 mx-auto overflow-hidden`}>
          {riskType ? (
            <View className="text-lg h-12 flex-row justify-between items-center">
              <Pressable onPress={() => setRiskType(null)}>
                <Text className="text-lg pl-2 text-red-500">Reset Type</Text>
              </Pressable>
              <View className="bg-blue-100 p-2 rounded-xl">
                <Text className="text-lg text-black">{riskType}</Text>
              </View>
            </View>
          ) : (
            <TouchableOpacity
              className={`bg-blue-100 transition-all h-12 rounded-xl flex justify-center`}
              onPress={setHeightFunc}
            >
              <Text className="text-lg px-2">Type of Risk</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            className="h-12 mt-2 bg-slate-700 rounded-lg p-2"
            onPress={() => {setRiskType("HOUSE"),setHeightFunc()}}
          >
            <Text className="text-lg text-center text-white">House</Text>
          </TouchableOpacity>
          <TouchableOpacity
            className="h-12 mt-1 bg-slate-700 rounded-lg p-2"
            onPress={() => {setRiskType("BUILDING"),setHeightFunc()}}
          >
            <Text className="text-lg text-center text-white">
              Non-Residential
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            className="h-12 mt-1 bg-slate-700 rounded-lg p-2"
            onPress={() => {setRiskType("VEHICLE"),setHeightFunc()}}
          >
            <Text className="text-lg text-center text-white">Vehicle</Text>
          </TouchableOpacity>
          <TouchableOpacity
            className="h-12 mt-1 bg-slate-700 rounded-lg p-2"
            onPress={() => {setRiskType("BOAT"),setHeightFunc()}}
          >
            <Text className="text-lg text-center text-white">Boat</Text>
          </TouchableOpacity>
          <TouchableOpacity
            className="h-12 mt-1 bg-slate-700 rounded-lg p-2"
            onPress={() => {setRiskType("OTHER"),setHeightFunc()}}
          >
            <Text className="text-lg text-center text-white">Other</Text>
          </TouchableOpacity>
        </View>
        <View className={`${islandHeight} w-[95%] mt-2 mx-auto overflow-hidden`}>
          {island ? (
            <View className="text-lg h-12 flex-row justify-between items-center">
              <Pressable onPress={() => setIsland(null)}>
                <Text className="text-lg pl-2 text-red-500">Reset Island</Text>
              </Pressable>
              <View className="bg-blue-100 p-2 rounded-xl">
                <Text className="text-lg text-black">{island}</Text>
              </View>
            </View>
          ) : (
            <TouchableOpacity
              className={`bg-blue-100 transition-all h-12 rounded-xl flex justify-center`}
              onPress={setIslandHeightFunc}
            >
              <Text className="text-lg px-2">Island Location</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            className="h-12 mt-2 bg-slate-700 rounded-lg p-2"
            onPress={() => {setIsland("GRENADA"),setIslandHeightFunc()}}
          >
            <Text className="text-lg text-center text-white">Grenada</Text>
          </TouchableOpacity>
          <TouchableOpacity
            className="h-12 mt-1 bg-slate-700 rounded-lg p-2"
            onPress={() => {setIsland("CARRIACOU"),setIslandHeightFunc()}}
          >
            <Text className="text-lg text-center text-white">
            Carriacou
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            className="h-12 mt-1 bg-slate-700 rounded-lg p-2"
            onPress={() => {setIsland("PETITE_MARTINIQUE"),setIslandHeightFunc()}}
          >
            <Text className="text-lg text-center text-white">Petite Martinique</Text>
          </TouchableOpacity>
          <TouchableOpacity
            className="h-12 mt-1 bg-slate-700 rounded-lg p-2"
            onPress={() => {setRiskType("OTHER"),setIslandHeightFunc()}}
          >
            <Text className="text-lg text-center text-white">Other</Text>
          </TouchableOpacity>
        </View>

        <TextInput
          className="text-lg h-12 bg-blue-100 text-black  m-2 p-2 rounded-xl "
          placeholder="Phone Number"
          autoCapitalize="none"
          value={phone}
          placeholderTextColor="black"
          onChangeText={setPhone}
        />
        <TextInput
          className="text-lg h-12 bg-blue-100 text-black  m-2 p-2 rounded-xl "
          placeholder="Policy Number"
          autoCapitalize="none"
          placeholderTextColor="black"
          value={policyNumber}
          onChangeText={setPolicyNumber}
        />
        <TextInput
          className="text-lg h-12 bg-blue-100 text-black  m-2 p-2 rounded-xl "
          placeholder="Adjuster"
          autoCapitalize="none"
          placeholderTextColor="black"
          value={adjuster}
          onChangeText={setAdjuster}
        />
      </View>

      <View>
        {images &&
          images.map((foo: any) => {
            return (
              <View>
                <Image src={foo.uri} className="w-20 h-20" />
              </View>
            );
          })}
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
});
