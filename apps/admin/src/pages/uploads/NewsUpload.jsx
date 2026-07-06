import { useState } from "react";
import {
  Box,
  Button,
  FormControl,
  FormLabel,
  Input,
  Textarea,
  Heading,
  useToast,
} from "@chakra-ui/react";
import axios from "axios";

const NewsUpload = () => {
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [image, setImage] = useState(null);
  const toast = useToast();

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!title || !summary || !image) {
      toast({
        title: "Please fill all fields.",
        status: "error",
        duration: 3000,
        isClosable: true,
      });
      return;
    }

    const formData = new FormData();
    formData.append("title", title);
    formData.append("summary", summary);
    formData.append("image", image);

    try {
      const res = await axios.post(
        "http://localhost:5000/api/news/upload",
        formData
      );

      console.log("✅ Upload response:", res.data);

      toast({
        title: "News uploaded successfully.",
        status: "success",
        duration: 3000,
        isClosable: true,
      });

      setTitle("");
      setSummary("");
      setImage(null);
    } catch (err) {
      console.error("🔥 Upload failed:", err);
      toast({
        title: "Upload failed.",
        status: "error",
        duration: 3000,
        isClosable: true,
      });
    }
  };

  return (
    <Box maxW="600px" mx="auto" mt={10} p={6} boxShadow="md" borderRadius="md">
      <Heading mb={6}>News - Upload</Heading>
      <form onSubmit={handleSubmit}>
        <FormControl mb={4} isRequired>
          <FormLabel>Title</FormLabel>
          <Input
            placeholder="Enter the news title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </FormControl>

        <FormControl mb={4} isRequired>
          <FormLabel>Summary</FormLabel>
          <Textarea
            placeholder="Enter the news summary"
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
          />
        </FormControl>

        <FormControl mb={4} isRequired>
          <FormLabel>Image</FormLabel>
          <Input
            type="file"
            onChange={(e) => setImage(e.target.files[0])}
            accept="image/*"
          />
        </FormControl>

        <Button colorScheme="teal" type="submit" width="full">
          Upload
        </Button>
      </form>
    </Box>
  );
};

export default NewsUpload;
