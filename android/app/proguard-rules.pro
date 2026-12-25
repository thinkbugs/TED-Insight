# Keep kotlinx.serialization generated serializers
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.**
-keepclassmembers class com.tedinsight.app.data.** { *** Companion; }
-keepclasseswithmembers class com.tedinsight.app.data.** { kotlinx.serialization.KSerializer serializer(...); }
