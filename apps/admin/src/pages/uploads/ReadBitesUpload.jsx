import React, { useState } from "react";
import {
  Box, Input, Textarea, Button, Heading, VStack, FormLabel, FormControl, useToast
} from "@chakra-ui/react";
import axios from "axios";

const ReadBitesUpload = () => {
  const toast = useToast();

  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [affiliateLink, setAffiliateLink] = useState("");
  const [image, setImage] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    if (!title || !summary || !affiliateLink || !image) {
      toast({
        title: "Validation Error",
        description: "All fields are required.",
        status: "error",
        duration: 3000,
        isClosable: true,
      });
      return;
    }

    try {
      setLoading(true);
      const formData = new FormData();
      formData.append("title", title);
      formData.append("summary", summary);
      formData.append("affiliateLink", affiliateLink);
      formData.append("image1", image);

      const response = await axios.post("http://localhost:5000/api/read-bites/upload", formData);
      console.log("✅ Upload Success:", response.data);

      toast({
        title: "Upload Successful",
        description: "Read Bites content uploaded!",
        status: "success",
        duration: 3000,
        isClosable: true,
      });

      setTitle("");
      setSummary("");
      setAffiliateLink("");
      setImage(null);
    } catch (error) {
      console.error("🔥 Upload Error:", error.message);
      toast({
        title: "Upload Failed",
        description: "Something went wrong. Try again.",
        status: "error",
        duration: 3000,
        isClosable: true,
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box p={6}>
      <Heading mb={6}>Upload Read Bites</Heading>
      <VStack spacing={4} align="stretch">
        <FormControl>
          <FormLabel>Book Title</FormLabel>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} />
        </FormControl>

        <FormControl>
          <FormLabel>Summary</FormLabel>
          <Textarea value={summary} onChange={(e) => setSummary(e.target.value)} />
        </FormControl>

        <FormControl>
          <FormLabel>Affiliate Link</FormLabel>
          <Input value={affiliateLink} onChange={(e) => setAffiliateLink(e.target.value)} />
        </FormControl>

        <FormControl>
          <FormLabel>Cover Image</FormLabel>
          <Input
            type="file"
            accept="image/*"
            onChange={(e) => setImage(e.target.files[0])}
          />
        </FormControl>

        <Button
          colorScheme="teal"
          onClick={handleSubmit}
          isLoading={loading}
        >
          Upload
        </Button>
      </VStack>
    </Box>
  );
};

export default ReadBitesUpload;
