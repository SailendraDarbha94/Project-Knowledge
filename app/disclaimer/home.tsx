import ParallaxScrollView from "@/components/ParallaxScrollView";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useNavigation } from "expo-router";
import { useEffect } from "react";
import { View, Text } from "react-native";

export default function HomeScreen() {
  const navigation = useNavigation();
  useEffect(() => {
    navigation.setOptions({
      headerShown: true,
      headerBackVisible: true,
      headerBackTitle: "Form",
      headerTitle: "Disclaimer",
    });
  }, [navigation]);
  return (
    <ParallaxScrollView
      headerBackgroundColor={{ light: "#D0D0D0", dark: "#353636" }}
      headerImage={<Ionicons size={310} name="code-slash" />}
    >
      <Text className="text-lg font-medium">
        This disclaimer governs your use of this mobile application (hereinafter
        called App); by using this App, you accept in full all the terms in this
        disclaimer. If you disagree with any part of this disclaimer, you must
        not use this App. Unless otherwise stated, eBiz Ltd (hereinafter
        referred to as eBiz) owns the intellectual property rights in the App
        and subject to the licence below, all these intellectual property rights
        are reserved. Licence to use App You may download this App for your own
        personal use only, subject to the restrictions below.
      </Text>
      <Text className="text-lg font-bold">You must not:</Text>
      <Text className="text-md font-semibold mt-4">
        (a) reproduce or duplicate the App.
      </Text>
      <Text className="text-md font-semibold mt-4">
        (b) edit or otherwise modify any material on the App. Limitation and
        Exclusion of Warranties and Liability This material contained within or
        released by this App is intended for informational purposes only. eBiz,
        staff of eBiz, Marisa Ahwai,any affiliated companies of eBiz and their
        staff (all hereinafter called Developers) have endeavoured to ensure
        that ALL the information provided within the APP or released by the APP
        is accurate, complete and timely. However, the Developers are not liable
        for any errors and/or omissions or incompleteness of information within
        or released by this App. Your use of any information within this App is
        at your own risk, for which the Developers shall not be liable. In the
        event of an emergency please contact the relevant local authorities. The
        persons displayed in this APP along with their personal details have
        been obtained from public sources or law enforcement agencies' and the
        Developers will not be responsible or liable if any person displayed is
        incorrectly labelled or any of their personal details are incorrect or
        inaccurate. The App also provides links to websites, these links are for
        your convenience only and the Developers do not endorse these websites
        or are responsible for their content. It is your responsibility to
        ensure that the information within these websites meets your
        requirements. Whilst we the Developers endeavour to ensure that the
        information within or released through this App is correct, we the
        Developers make no presentations or warranties of any kind, express or
        implied, about its completeness, accuracy, reliability or suitability
        nor do we commit to ensuring that the App remains available or that the
        material on the App is kept up to date. In no event shall the Developers
        be liable for any loss, suffering, damage, injury including without
        limitation, direct, indirect or consequential loss or damage or injury,
        or any loss damage or injury whatsoever arising in connection with your
        use and/or a third party use or inability to use this App.{" "}
      </Text>
      <Text className="text-md font-semibold mt-4">
        {" "}
        (c) Revisions The Developers may revise this disclaimer from time to
        time. The revised disclaimer will apply to the use of the App from the
        date of publication of the revised disclaimer.
      </Text>
      <Text className="text-md font-semibold mt-4">
        (d) Entire agreement This disclaimer constitutes the entire agreement
        between you and the Developers in relation to your use of this App and
        supersedes all previous agreements written or oral in respect of your
        use of this App. Law and jurisdiction This disclaimer will be governed
        by and construed in accordance with English law, and any disputes
        relating to this disclaimer will be subject to the exclusive
        jurisdiction of the courts of The Commonwealth of The Bahamas.
      </Text>
      <Text className="text-md font-semibold mt-4">
        Pictures within APP The pictures contained within or released by the APP
        have been obtained from public sources or law enforcement agencies and
        the Developers are not responsible or liable for any resemblance to
        another person either living or dead or the incorrect labelling of any
        person.
      </Text>
      <Text className="text-md font-semibold my-4">
        {" "}
        Development Company's Contact Information The full name of the
        development company is eBiz Ltd, We are incorporated under the laws of
        The Commonwealth of The Bahamas. You can contact us via our website at
        www.ebiz-ltd.com
      </Text>
    </ParallaxScrollView>
  );
}
