import { Text, Pressable, View, StyleSheet, Platform } from "react-native";
import { useRef, useState } from "react";
import DateTimePicker from "@react-native-community/datetimepicker";
import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { TouchableOpacity } from "react-native-gesture-handler";

export default function DatePicker({handleDateChange}:any) {
  const [date, setDate] = useState(new Date(1598051730000));
  const [show, setShow] = useState<boolean>(true);
  const onChange = (event: any, selectedDate: any) => {
    const currentDate = selectedDate;
    setDate(currentDate);
    setShow(false);
  };
  if (Platform.OS === "android") {
    const showMode = (currentMode: any | undefined) => {
      DateTimePickerAndroid.open({
        value: date,
        onChange,
        mode: "date",
        is24Hour: false,
      });
    };

    const showDatepicker = () => {
      showMode("date");
    };

    const showTimepicker = () => {
      showMode("time");
    };
    return (
      <View style={styles.androidDateTime}>
        <Pressable onPress={showDatepicker}>
          <Text>
            {date.toLocaleDateString([], {
              weekday: "short",
              year: "numeric",
              month: "short",
              day: "2-digit",
            })}
          </Text>
        </Pressable>
        <Pressable onPress={showTimepicker}>
          <Text>
            {date.toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </Text>
        </Pressable>
      </View>
    );
  } else {
    return (
      <View className=" w-[95%] h-12 mx-auto flex-row items-center justify-between text-lg  text-black py-1 rounded-xl">
        {show ? (
          <Pressable className="bg-blue-100 h-12 flex justify-center items-center rounded-xl px-2">
            <Text className="text-lg">Date of Birth</Text>
          </Pressable>
        ) : (
          <Pressable onPress={() => setShow(true)}>
            <Text className="text-lg pl-2 text-red-500">Reset Date</Text>
          </Pressable>
        )}
        {show ? (
          <DateTimePicker
            testID="dateTimePicker"
            value={date}
            mode="date"
            onChange={onChange}
          />
        ) : (
          <View className="bg-blue-100 flex justify-center items-center h-12 rounded-xl px-2">
            <Text className="text-lg">{date.toLocaleDateString()}</Text>
          </View>
        )}
      </View>
    );
  }
}

const styles = StyleSheet.create({
  androidDateTime: {
    flexDirection: "row",
    justifyContent: "space-around",
  },
});
